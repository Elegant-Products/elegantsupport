import { emptyStoreSnapshot, normalizeStoreUrl } from "../../shared/stores";
import type {
  FluentCartApproval,
  FluentCartApprovalProblem,
  StoreConnectionTest,
  StoreCustomerSnapshot,
  StoreLicence,
  StoreLicenceSite,
  StoreLicencesUnavailable,
  StoreOrder,
  StoreProblem,
  StoreSubscription,
} from "../../shared/types";
import { toBase64 } from "../lib/secret-box";
import { STORE_LIST_LIMIT, STORE_REQUEST_TIMEOUT_MS, StoreError, type StoreConnector, type StoreLicenceActions, type StoreLicenceRecord } from "./connector";

/**
 * FluentCart's REST API (https://dev.fluentcart.com/restapi), read with a WordPress
 * Application Password over HTTP Basic. A lookup is one customer search, then their
 * orders, subscriptions and licences at once:
 *
 * - GET /customers?search=<email>: a free-text search, so the customer is the result
 *   whose email is the same, ignoring case. Needs customers/view.
 * - GET /customers/{id}/orders: newest first. Needs customers/view.
 * - GET /subscriptions?search=<email>: kept only when customer_id is theirs. Needs subscriptions/view.
 * - GET /licensing/licenses/customer/{id}: FluentCart Pro only. Without Pro (404) or
 *   without licenses/view (403) the snapshot has no licences and says why.
 * - GET /wp-json/?_fields=url: where WordPress itself is, for links to its admin.
 *
 * Copying a key or listing a licence's sites reads GET /licensing/licenses/{id}. Changing
 * a licence, when the workspace turned that on, is a POST under the same address and needs
 * licenses/manage: deactivate_site, extend-validity and regenerate-key.
 *
 * Money is in cents and times are GMT ("2026-01-15 00:00:00"), as FluentCart documents.
 * Fields are read defensively: a missing one becomes empty, never an error. Requests
 * don't follow redirects, so the password only ever goes to the saved address. Logs
 * carry the path and status, never the password, the email or the store's answer.
 */

export interface FluentCartCredentials {
  storeUrl: string;
  username: string;
  applicationPassword: string;
  /** The workspace lets its team change licences. */
  licenceActions: boolean;
}

const API_PATH = "/wp-json/fluent-cart/v2";
/** Customers one email search reads. More than one customer rarely matches an email; the exact match is picked from these. */
const CUSTOMER_SEARCH_SIZE = 50;

type JsonObject = Record<string, unknown>;

/** The store's answer: its body, or the status and WordPress error code it refused the request with. */
type StoreAnswer = { ok: true; body: JsonObject } | { ok: false; status: number; code: string };

// ---------- Reading FluentCart's JSON ----------

function asObject(value: unknown): JsonObject {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
}

function asList(value: unknown): JsonObject[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const list: JsonObject[] = [];
  for (const item of value) {
    list.push(asObject(item));
  }
  return list;
}

function readText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return "";
}

/** WordPress sends some numbers as strings ("3"). Anything else is 0. */
function readNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return 0;
}

/** FluentCart's GMT "2026-01-15 00:00:00" as an ISO time; null when it's empty or not a time. */
function readTime(value: unknown): string | null {
  const text = readText(value).trim();
  if (text === "") {
    return null;
  }
  let iso = text;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) {
    iso = `${text.replace(" ", "T")}Z`;
  }
  const time = new Date(iso);
  if (Number.isNaN(time.getTime())) {
    return null;
  }
  return time.toISOString();
}

/** The rows of one of FluentCart's paginated lists, like { customers: { data: [...] } }. */
function pageRows(body: JsonObject, key: string): JsonObject[] {
  return asList(asObject(body[key]).data);
}

// ---------- Requests ----------

function authorization(credentials: FluentCartCredentials): string {
  const pair = `${credentials.username}:${credentials.applicationPassword}`;
  return `Basic ${toBase64(new TextEncoder().encode(pair))}`;
}

/** A query value given as a list is sent once per item, like with[]=product&with[]=productVariant. */
type Query = Record<string, string | string[]>;

function apiUrl(credentials: FluentCartCredentials, path: string, query: Query): string {
  const url = new URL(`${credentials.storeUrl}${API_PATH}${path}`);
  for (const [name, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        url.searchParams.append(name, item);
      }
    } else {
      url.searchParams.set(name, value);
    }
  }
  return url.toString();
}

/** The given fields of WordPress's REST index, or null when it doesn't answer. */
async function readRestIndex(storeUrl: string, fields: string): Promise<JsonObject | null> {
  try {
    const response = await fetchStore(`${storeUrl}/wp-json/?_fields=${fields}`, "/wp-json/", { Accept: "application/json" });
    if (!response.ok) {
      return null;
    }
    return asObject(await response.json());
  } catch {
    return null;
  }
}

/** WordPress's error code from a refusal, like "rest_no_route"; "" when the body isn't WordPress's JSON. */
async function errorCodeOf(response: Response): Promise<string> {
  try {
    return readText(asObject(await response.json()).code);
  } catch {
    return "";
  }
}

/** What a request that changes something sends. Without one, a request only reads. */
type Change = Record<string, string>;

/** One request to the store: a GET, or a POST when it carries a change. No answer in time, or a redirect, is "unreachable". */
async function fetchStore(url: string, path: string, headers: Record<string, string>, change?: Change): Promise<Response> {
  const request: RequestInit = { headers, redirect: "manual", signal: AbortSignal.timeout(STORE_REQUEST_TIMEOUT_MS) };
  if (change) {
    request.method = "POST";
    request.headers = { ...headers, "Content-Type": "application/json" };
    request.body = JSON.stringify(change);
  }
  let response: Response;
  try {
    response = await fetch(url, request);
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    console.error("Elegant Support couldn't reach the FluentCart store", { path, reason });
    throw new StoreError("unreachable");
  }
  if (response.status >= 300 && response.status < 400) {
    console.error("The FluentCart store redirected a request", { path, status: response.status });
    throw new StoreError("unreachable");
  }
  return response;
}

async function requestStore(credentials: FluentCartCredentials, path: string, query: Query, change?: Change): Promise<StoreAnswer> {
  const headers = { Authorization: authorization(credentials), Accept: "application/json" };
  const response = await fetchStore(apiUrl(credentials, path, query), path, headers, change);
  if (!response.ok) {
    const code = await errorCodeOf(response);
    console.error("The FluentCart store refused a request", { path, status: response.status, code });
    return { ok: false, status: response.status, code };
  }
  try {
    return { ok: true, body: asObject(await response.json()) };
  } catch {
    console.error("The FluentCart store's answer wasn't JSON", { path });
    throw new StoreError("unexpectedAnswer");
  }
}

/** A 404 without FluentCart's route (or from a site that isn't WordPress) means FluentCart isn't there. */
function problemFor(status: number, code: string): StoreProblem {
  if (status === 401) {
    return "wrongPassword";
  }
  if (status === 403) {
    return "missingPermission";
  }
  if (status === 404 && (code === "rest_no_route" || code === "")) {
    return "notInstalled";
  }
  return "unexpectedAnswer";
}

/** The body of a request that must work; a refusal becomes a StoreError. */
async function getJson(credentials: FluentCartCredentials, path: string, query: Query): Promise<JsonObject> {
  const answer = await requestStore(credentials, path, query);
  if (!answer.ok) {
    throw new StoreError(problemFor(answer.status, answer.code));
  }
  return answer.body;
}

/** Licensing is FluentCart Pro's: its routes 404 without Pro, and 403 for a user without licenses/view. */
function licencesUnavailableFor(status: number): StoreLicencesUnavailable | null {
  if (status === 404) {
    return "notSupported";
  }
  if (status === 403) {
    return "missingPermission";
  }
  return null;
}

// ---------- A customer's records ----------

/** The search's customer whose email is this one, ignoring case and spaces around it. */
function customerWithEmail(customers: JsonObject[], email: string): JsonObject | null {
  const wanted = email.trim().toLowerCase();
  for (const customer of customers) {
    if (readText(customer.email).trim().toLowerCase() === wanted) {
      return customer;
    }
  }
  return null;
}

function toOrder(row: JsonObject): StoreOrder {
  const id = readText(row.id);
  const currency = readText(row.currency);
  return {
    id,
    invoiceNumber: readText(row.invoice_no) || `#${id}`,
    createdAt: readTime(row.created_at),
    total: readNumber(row.total_amount),
    currency: currency || null,
    status: readText(row.status),
    paymentStatus: readText(row.payment_status),
  };
}

function toSubscription(row: JsonObject): StoreSubscription {
  return {
    id: readText(row.id),
    product: readText(row.item_name),
    status: readText(row.status),
    amount: readNumber(row.recurring_amount),
    interval: readText(row.billing_interval),
    nextBillingAt: readTime(row.next_billing_date),
  };
}

/** The product's name: the admin list nests it as product.post_title; the customer portal's shape calls it title. */
function licenceProduct(row: JsonObject): string {
  const name = readText(asObject(row.product).post_title) || readText(row.title);
  if (name) {
    return name;
  }
  return `#${readText(row.product_id)}`;
}

/** The variation's name, like "Business" (product_variant.variation_title on a real store). */
function licencePlan(row: JsonObject): string | null {
  const plan = readText(asObject(row.product_variant).variation_title);
  return plan || null;
}

/** A limit of 0 is unlimited. Only the key's last four characters are kept. */
function toLicence(row: JsonObject): StoreLicence {
  const limit = readNumber(row.limit);
  return {
    id: readText(row.id),
    product: licenceProduct(row),
    plan: licencePlan(row),
    status: readText(row.status),
    expiresAt: readTime(row.expiration_date),
    sitesUsed: readNumber(row.activation_count),
    siteLimit: limit === 0 ? null : limit,
    keyEnding: readText(row.license_key).slice(-4),
  };
}

async function readOrders(credentials: FluentCartCredentials, customerId: string): Promise<StoreOrder[]> {
  const path = `/customers/${encodeURIComponent(customerId)}/orders`;
  const body = await getJson(credentials, path, { per_page: String(STORE_LIST_LIMIT), sort_by: "id", sort_type: "desc" });
  const orders: StoreOrder[] = [];
  for (const row of pageRows(body, "orders")) {
    orders.push(toOrder(row));
  }
  return orders;
}

/**
 * The search also matches item names and other fields, so only rows with their
 * customer_id stay. FluentCart documents this list under "data"; "subscriptions" is
 * read too, in case a version names it like its other lists.
 */
async function readSubscriptions(credentials: FluentCartCredentials, email: string, customerId: string): Promise<StoreSubscription[]> {
  const body = await getJson(credentials, "/subscriptions", { search: email, per_page: String(CUSTOMER_SEARCH_SIZE) });
  let rows = pageRows(body, "data");
  if (rows.length === 0) {
    rows = pageRows(body, "subscriptions");
  }
  const subscriptions: StoreSubscription[] = [];
  for (const row of rows) {
    if (readText(row.customer_id) === customerId && subscriptions.length < STORE_LIST_LIMIT) {
      subscriptions.push(toSubscription(row));
    }
  }
  return subscriptions;
}

interface LicencesRead {
  licences: StoreLicence[];
  unavailable: StoreLicencesUnavailable | null;
}

/**
 * The licence list searched by email, keeping rows with their customer_id, with each
 * licence's product and plan. FluentCart Pro's per-customer route
 * (/licensing/licenses/customer/{id}) fails its own permission check in FluentCart Pro
 * (seen 2026-10-28 on a real store: "Permission Callback Error" for an administrator),
 * so the list is used instead.
 */
async function readLicences(credentials: FluentCartCredentials, email: string, customerId: string): Promise<LicencesRead> {
  const query: Query = { search: email, per_page: String(CUSTOMER_SEARCH_SIZE), "with[]": ["product", "productVariant"] };
  const answer = await requestStore(credentials, "/licensing/licenses", query);
  if (!answer.ok) {
    const unavailable = licencesUnavailableFor(answer.status);
    if (unavailable === null) {
      throw new StoreError(problemFor(answer.status, answer.code));
    }
    return { licences: [], unavailable };
  }
  const licences: StoreLicence[] = [];
  for (const row of pageRows(answer.body, "licenses")) {
    if (readText(row.customer_id) === customerId && licences.length < STORE_LIST_LIMIT) {
      licences.push(toLicence(row));
    }
  }
  return { licences, unavailable: null };
}

async function findCustomer(credentials: FluentCartCredentials, email: string): Promise<JsonObject | null> {
  const search = await getJson(credentials, "/customers", { search: email, per_page: String(CUSTOMER_SEARCH_SIZE) });
  return customerWithEmail(pageRows(search, "customers"), email);
}

/**
 * Where WordPress's admin is. WordPress can live in another folder or on another host than
 * the site's address, and only its REST index says so. Without an answer, the store's address.
 */
async function readAdminUrl(storeUrl: string): Promise<string> {
  const index = await readRestIndex(storeUrl, "url");
  if (index === null) {
    return storeUrl;
  }
  return normalizeStoreUrl(readText(index.url)) ?? storeUrl;
}

async function lookupCustomer(credentials: FluentCartCredentials, email: string): Promise<StoreCustomerSnapshot> {
  const customer = await findCustomer(credentials, email);
  if (!customer) {
    return emptyStoreSnapshot();
  }
  const customerId = readText(customer.id);
  const [orders, subscriptions, licencesRead, adminUrl] = await Promise.all([
    readOrders(credentials, customerId),
    readSubscriptions(credentials, email, customerId),
    readLicences(credentials, email, customerId),
    readAdminUrl(credentials.storeUrl),
  ]);
  let currency: string | null = null;
  if (orders.length > 0) {
    currency = orders[0].currency;
  }
  return {
    found: true,
    customerId,
    adminUrl,
    lifetimeValue: readNumber(customer.ltv),
    purchaseCount: readNumber(customer.purchase_count),
    currency,
    licences: licencesRead.licences,
    licencesUnavailable: licencesRead.unavailable,
    subscriptions,
    orders,
  };
}

/** The sites in a licence's activations. */
function toLicenceSites(activations: JsonObject[]): StoreLicenceSite[] {
  const sites: StoreLicenceSite[] = [];
  for (const activation of activations) {
    sites.push({
      id: readText(activation.id),
      address: readText(asObject(activation.site).site_url),
      isLocal: readNumber(activation.is_local) === 1,
    });
  }
  return sites;
}

/** FluentCart's own 404 for a licence that isn't there, unlike WordPress's for a missing route. */
const LICENCE_NOT_FOUND = "fluent_cart_entity_not_found";

/** The customer is looked up again rather than trusted from the snapshot, so a licence counts as theirs by the same rule. */
async function readLicence(credentials: FluentCartCredentials, email: string, licenceId: string): Promise<StoreLicenceRecord | null> {
  if (!/^\d+$/.test(licenceId)) {
    return null;
  }
  const [customer, answer] = await Promise.all([findCustomer(credentials, email), requestStore(credentials, `/licensing/licenses/${licenceId}`, {})]);
  if (!answer.ok) {
    if (answer.code === LICENCE_NOT_FOUND) {
      return null;
    }
    throw new StoreError(problemFor(answer.status, answer.code));
  }
  const row = asObject(answer.body.license);
  if (customer === null || readText(row.customer_id) !== readText(customer.id)) {
    return null;
  }
  return {
    // This answer holds the product beside the licence, not in it like the list.
    licence: toLicence({ ...row, product: answer.body.product }),
    key: readText(row.license_key),
    sites: toLicenceSites(asList(answer.body.activations)),
  };
}

// ---------- Changing a licence ----------

/** FluentCart keeps times in GMT as "2026-01-15 00:00:00". */
function toStoreTime(time: Date): string {
  return time.toISOString().slice(0, 19).replace("T", " ");
}

/** The licence id was checked by readLicence, which found the licence. */
async function changeLicence(credentials: FluentCartCredentials, licenceId: string, action: string, change: Change): Promise<void> {
  const answer = await requestStore(credentials, `/licensing/licenses/${licenceId}/${action}`, {}, change);
  if (!answer.ok) {
    throw new StoreError(problemFor(answer.status, answer.code));
  }
}

function licenceActionsFor(credentials: FluentCartCredentials): StoreLicenceActions | null {
  if (!credentials.licenceActions) {
    return null;
  }
  return {
    removeSite: (licenceId, siteId) => changeLicence(credentials, licenceId, "deactivate_site", { activation_id: siteId }),
    extend: (licenceId, newExpiry) => changeLicence(credentials, licenceId, "extend-validity", { expiration_date: toStoreTime(newExpiry) }),
    replaceKey: (licenceId) => changeLicence(credentials, licenceId, "regenerate-key", {}),
  };
}

/** Reads one row of each list the card shows, so a missing capability shows up here and not on a ticket. */
async function testConnection(credentials: FluentCartCredentials): Promise<StoreConnectionTest> {
  try {
    await getJson(credentials, "/customers", { per_page: "1" });
    await getJson(credentials, "/subscriptions", { per_page: "1" });
    const licences = await requestStore(credentials, "/licensing/licenses", { per_page: "1" });
    if (licences.ok) {
      return { problem: null, licencesUnavailable: null };
    }
    const unavailable = licencesUnavailableFor(licences.status);
    if (unavailable === null) {
      return { problem: problemFor(licences.status, licences.code), licencesUnavailable: null };
    }
    return { problem: null, licencesUnavailable: unavailable };
  } catch (error) {
    if (error instanceof StoreError) {
      return { problem: error.problem, licencesUnavailable: null };
    }
    throw error;
  }
}

export function fluentCartConnector(credentials: FluentCartCredentials): StoreConnector {
  return {
    id: "fluentcart",
    storeUrl: credentials.storeUrl,
    lookupCustomer: (email) => lookupCustomer(credentials, email),
    readLicence: (email, licenceId) => readLicence(credentials, email, licenceId),
    licenceActions: licenceActionsFor(credentials),
    testConnection: () => testConnection(credentials),
  };
}

// ---------- Approving the connection in WordPress ----------

const FLUENTCART_NAMESPACE = "fluent-cart/v2";

function noApproval(problem: FluentCartApprovalProblem): FluentCartApproval {
  return { approvalUrl: null, problem };
}

/** Whether a link the store gave opens on the store itself, over https. */
function isOnStore(link: string, storeUrl: string): boolean {
  try {
    const url = new URL(link);
    return url.protocol === "https:" && url.host === new URL(storeUrl).host;
  } catch {
    return false;
  }
}

/** Finds the screen where the store's owner approves, checking first that a connection could work. */
export async function findFluentCartApproval(storeUrl: string): Promise<FluentCartApproval> {
  // Which plugins' APIs are there, and where the Authorize Application screen is.
  const index = await readRestIndex(storeUrl, "namespaces,authentication");
  if (index === null || !Array.isArray(index.namespaces)) {
    return noApproval("unreachable");
  }
  if (!index.namespaces.includes(FLUENTCART_NAMESPACE)) {
    return noApproval("notInstalled");
  }
  const applicationPasswords = asObject(asObject(index.authentication)["application-passwords"]);
  const approvalUrl = readText(asObject(applicationPasswords.endpoints).authorization);
  if (approvalUrl === "") {
    return noApproval("passwordsOff");
  }
  if (!isOnStore(approvalUrl, storeUrl)) {
    return noApproval("differentAddress");
  }
  return { approvalUrl, problem: null };
}

import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { Inbox, SearchX, Users } from "lucide-react";
import type { Customer } from "../../../../shared/types";
import { useCustomers } from "../../../api/queries";
import { Avatar } from "../../../components/badges";
import { Button, ButtonLink } from "../../../components/button";
import { TextInput } from "../../../components/fields";
import { EmptyCard, LoadingCard, PageHeader } from "../../../components/layout";
import { SectionError } from "../../../components/states";
import { RowLink, Table, TableBody, TableHeader, TableRow, Td, Th } from "../../../components/table";
import { relativeTime } from "../../../lib/format";
import { LicenceBadge } from "./licence-badge";

const SEARCH_DELAY_MS = 250;

/** Everyone who has written in. The search text lives in the URL (?search=) so a link opens the same results. */
export function CustomersPage() {
  const { t } = useTranslation("customers");
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const [searchText, setSearchText] = useState(search);
  const customers = useCustomers(search);

  // Wait for a pause in typing before the URL (and so the list) changes.
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchText.trim();
      if (trimmed === search) {
        return;
      }
      setSearchParams(trimmed ? { search: trimmed } : {}, { replace: true });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText, search, setSearchParams]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 p-6">
      <PageHeader title={t("common:nav.customers")} description={t("list.description")} />
      <form role="search" onSubmit={(event) => event.preventDefault()}>
        <TextInput
          search
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          placeholder={t("list.searchPlaceholder")}
          aria-label={t("list.searchLabel")}
          fieldClassName="max-w-sm"
        />
      </form>
      <CustomerList
        search={search}
        customers={customers.data}
        isPending={customers.isPending}
        isError={customers.isError}
        isRefreshing={customers.isPlaceholderData}
        retry={() => void customers.refetch()}
        retrying={customers.isFetching}
        clearSearch={() => setSearchText("")}
      />
    </div>
  );
}

interface CustomerListProps {
  search: string;
  customers: Customer[] | undefined;
  isPending: boolean;
  isError: boolean;
  isRefreshing: boolean;
  retry: () => void;
  retrying: boolean;
  clearSearch: () => void;
}

function CustomerList({ search, customers, isPending, isError, isRefreshing, retry, retrying, clearSearch }: CustomerListProps) {
  const { t } = useTranslation("customers");

  if (isPending) {
    return <LoadingCard rows={6} />;
  }
  if (isError || !customers) {
    return <SectionError what={t("list.what")} onRetry={retry} retrying={retrying} />;
  }
  if (customers.length === 0 && search) {
    return (
      <EmptyCard
        icon={<SearchX className="size-5" />}
        title={t("list.emptySearch.title", { search })}
        body={t("list.emptySearch.body")}
        action={<Button onClick={clearSearch}>{t("list.emptySearch.action")}</Button>}
      />
    );
  }
  if (customers.length === 0) {
    return (
      <EmptyCard
        icon={<Users className="size-5" />}
        title={t("list.empty.title")}
        body={t("list.empty.body")}
        action={
          <ButtonLink to="/inbox/unassigned" icon={<Inbox className="size-4" aria-hidden="true" />}>
            {t("list.empty.action")}
          </ButtonLink>
        }
      />
    );
  }
  return <CustomersTable customers={customers} dimmed={isRefreshing} />;
}

function CustomersTable({ customers, dimmed }: { customers: Customer[]; dimmed: boolean }) {
  const { t } = useTranslation("customers");

  return (
    <Table caption={t("list.tableLabel")} busy={dimmed}>
      <TableHeader>
        <Th>{t("list.columns.customer")}</Th>
        <Th>{t("list.columns.company")}</Th>
        <Th>{t("list.columns.licence")}</Th>
        <Th align="right">{t("list.columns.tickets")}</Th>
        <Th>{t("list.columns.lastSeen")}</Th>
      </TableHeader>
      <TableBody>
        {customers.map((customer) => (
          <CustomerRow key={customer.id} customer={customer} />
        ))}
      </TableBody>
    </Table>
  );
}

function CustomerRow({ customer }: { customer: Customer }) {
  const { t } = useTranslation("customers");

  return (
    <TableRow linked>
      <Td>
        <div className="flex items-center gap-3">
          <Avatar name={customer.name} size={32} />
          <div className="flex min-w-0 flex-col">
            <RowLink to={`/people/customers/${customer.id}`} className="truncate">
              {customer.name}
            </RowLink>
            <span className="truncate text-muted">{customer.email}</span>
          </div>
        </div>
      </Td>
      <Td>{customer.company ?? t("list.noCompany")}</Td>
      <Td>
        <LicenceCell licence={customer.licence} />
      </Td>
      <Td align="right" numeric>
        {customer.ticketCount}
      </Td>
      <Td muted nowrap>
        {relativeTime(customer.lastSeenAt, t)}
      </Td>
    </TableRow>
  );
}

function LicenceCell({ licence }: { licence: Customer["licence"] }) {
  const { t } = useTranslation("customers");
  if (!licence) {
    return <span className="text-muted">{t("list.noLicence")}</span>;
  }
  return (
    <div className="flex items-center gap-2">
      <LicenceBadge status={licence.status} />
      <span className="truncate text-text">{licence.product}</span>
    </div>
  );
}

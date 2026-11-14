import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, X } from "lucide-react";
import type { Customer, Id } from "../../../shared/types";
import { useCustomers } from "../../api/queries";
import { Avatar } from "../../components/badges";
import { Button, IconButton } from "../../components/button";
import { FieldShell, TextInput } from "../../components/fields";
import { Popover } from "../../components/popover";
import { OptionRow } from "../../components/select-option-row";
import { Spinner } from "../../components/states";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { focusField, isValidEmail } from "../../lib/validation";

/** Who a new conversation goes to, as the form shows it: a customer, or an address that becomes a new customer when it's sent. */
export type PickedRecipient = { kind: "customer"; customerId: Id; name: string; email: string } | { kind: "email"; email: string };

/** At most this many customers are offered at once. */
const MAX_SUGGESTIONS = 6;
const SEARCH_DELAY_MS = 200;

/** One choice in the list: a matching customer, or the typed address as a new customer. */
type Suggestion = { value: string; recipient: PickedRecipient; label: string; description: string; isNew: boolean };

function customerSuggestion(customer: Customer): Suggestion {
  return {
    value: customer.id,
    recipient: { kind: "customer", customerId: customer.id, name: customer.name, email: customer.email },
    label: customer.name,
    description: customer.email,
    isNew: false,
  };
}

function hasEmail(customers: Customer[], email: string): boolean {
  const wanted = email.toLowerCase();
  for (const customer of customers) {
    if (customer.email.toLowerCase() === wanted) {
      return true;
    }
  }
  return false;
}

interface RecipientFieldProps {
  id: string;
  label: string;
  value: PickedRecipient | null;
  onChange: (value: PickedRecipient | null) => void;
  error: string | null;
}

/**
 * The To field. Typing searches customers by name, email or company; an
 * address nobody has yet is offered as a new customer. Once someone is
 * picked, they show as a card with × to pick someone else.
 */
export function RecipientField({ id, label, value, onChange, error }: RecipientFieldProps) {
  // The search box and the card swap places, so focus moves to whichever now holds the field's id once it has rendered.
  function changeAndKeepFocus(next: PickedRecipient | null) {
    onChange(next);
    requestAnimationFrame(() => focusField(id));
  }

  if (value) {
    return <PickedRecipientCard id={id} label={label} recipient={value} onClear={() => changeAndKeepFocus(null)} />;
  }
  return <RecipientSearch id={id} label={label} onPick={changeAndKeepFocus} error={error} />;
}

function PickedRecipientCard({ id, label, recipient, onClear }: { id: string; label: string; recipient: PickedRecipient; onClear: () => void }) {
  const { t } = useTranslation("inbox");
  let name = recipient.email;
  let detail = t("newConversation.newCustomer");
  if (recipient.kind === "customer") {
    name = recipient.name;
    detail = recipient.email;
  }
  return (
    <FieldShell id={id} label={label} required>
      <div className="flex h-control items-center gap-2.5 rounded-control border border-line-strong bg-surface pr-1 pl-2.5">
        <Avatar name={name} size={24} />
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate text-sm font-medium text-ink">{name}</span>
          <span className="truncate text-xs text-muted">{detail}</span>
        </span>
        <IconButton id={id} size="small" label={t("newConversation.changeRecipient")} onClick={onClear}>
          <X className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
    </FieldShell>
  );
}

function RecipientSearch({ id, label, onPick, error }: { id: string; label: string; onPick: (value: PickedRecipient) => void; error: string | null }) {
  const { t } = useTranslation("inbox");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const customers = useCustomers(search);
  const suggestions = buildSuggestions(customers.data?.items ?? [], query.trim(), t("newConversation.newCustomerOption", { email: query.trim() }));
  const activeSuggestion = suggestions[activeIndex];

  function pick(suggestion: Suggestion | undefined) {
    if (!suggestion) {
      return;
    }
    setOpen(false);
    onPick(suggestion.recipient);
  }

  function move(step: number) {
    if (suggestions.length === 0) {
      return;
    }
    setOpen(true);
    setActiveIndex((activeIndex + step + suggestions.length) % suggestions.length);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    }
    if (event.key === "Enter" && open) {
      event.preventDefault();
      pick(activeSuggestion);
    }
    if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={anchorRef}>
      <TextInput
        id={id}
        label={label}
        required
        error={error}
        value={query}
        placeholder={t("newConversation.toPlaceholder")}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeSuggestion ? `${listId}-${activeIndex}` : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <Popover anchorRef={anchorRef} open={open} onDismiss={() => setOpen(false)}>
        <div id={listId} role="listbox" aria-label={label} className="flex max-h-72 flex-col overflow-y-auto p-1">
          <SuggestionStatus customers={customers} hasSuggestions={suggestions.length > 0} query={query.trim()} />
          {suggestions.map((suggestion, index) => (
            <OptionRow
              key={suggestion.value}
              id={`${listId}-${index}`}
              option={{
                value: suggestion.value,
                label: suggestion.label,
                description: suggestion.description,
                icon: suggestion.isNew ? <UserPlus className="size-4" /> : <Avatar name={suggestion.label} size={20} />,
              }}
              multiple={false}
              selected={false}
              active={index === activeIndex}
              onHover={() => setActiveIndex(index)}
              onPick={() => pick(suggestion)}
            />
          ))}
        </div>
      </Popover>
    </div>
  );
}

/** The matching customers, then the typed address as a new customer when it's a full address nobody has. */
function buildSuggestions(customers: Customer[], query: string, newCustomerLabel: string): Suggestion[] {
  const suggestions: Suggestion[] = [];
  for (const customer of customers.slice(0, MAX_SUGGESTIONS)) {
    suggestions.push(customerSuggestion(customer));
  }
  if (isValidEmail(query) && !hasEmail(customers, query)) {
    suggestions.push({ value: "new", recipient: { kind: "email", email: query }, label: newCustomerLabel, description: "", isNew: true });
  }
  return suggestions;
}

interface SuggestionStatusProps {
  customers: ReturnType<typeof useCustomers>;
  hasSuggestions: boolean;
  query: string;
}

/** Above the list: searching, a failed search with Try again, or why nothing matches. */
function SuggestionStatus({ customers, hasSuggestions, query }: SuggestionStatusProps) {
  const { t } = useTranslation("inbox");
  if (customers.isError) {
    return (
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[13px] text-danger">
        <span role="alert">{t("newConversation.searchFailed")}</span>
        <Button size="small" variant="ghost" onClick={() => void customers.refetch()} loading={customers.isFetching}>
          {t("common:actions.retry")}
        </Button>
      </div>
    );
  }
  if (customers.isPending) {
    return (
      <p className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-muted">
        <Spinner size={14} />
        {t("newConversation.searching")}
      </p>
    );
  }
  if (!hasSuggestions) {
    return <p className="px-2.5 py-2 text-[13px] text-muted">{t("newConversation.noMatches", { query })}</p>;
  }
  return null;
}

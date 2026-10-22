import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { MoreHorizontal, User, UserRound } from "lucide-react";
import type { Customer } from "../../../shared/types";
import { useCustomer } from "../../api/queries";
import { Avatar } from "../../components/badges";
import { IconButton } from "../../components/button";
import { CopyButton } from "../../components/copy";
import { Menu, MenuItem } from "../../components/menu";
import { PropertyList, PropertyTextRow } from "../../components/property-list";
import { SidebarCard } from "../../components/sidebar-card";
import { SectionError, Skeleton } from "../../components/states";
import { formatDate, relativeTime } from "../../lib/format";

/** Who the customer is: name, email to copy, company, how long they've been a customer and when they were last seen. */
export function CustomerCard({ customerId }: { customerId: string }) {
  const { t } = useTranslation("inbox");
  const customer = useCustomer(customerId);

  if (customer.isPending) {
    return (
      <SidebarCard title={t("details.customer")} icon={<User className="size-4" />}>
        <CustomerSkeleton />
      </SidebarCard>
    );
  }
  if (customer.isError || !customer.data) {
    return <SectionError what={t("details.customer")} onRetry={() => void customer.refetch()} retrying={customer.isFetching} />;
  }

  const data = customer.data;
  return (
    <SidebarCard title={t("details.customer")} icon={<User className="size-4" />} action={<CustomerMenu customer={data} />}>
      <CustomerIdentity customer={data} />
      <PropertyList>
        <PropertyTextRow label={t("details.company")} value={data.company ?? "–"} />
        <PropertyTextRow label={t("details.customerSince")} value={formatDate(data.createdAt)} />
        <PropertyTextRow label={t("details.lastSeen")} value={relativeTime(data.lastSeenAt, t)} />
      </PropertyList>
    </SidebarCard>
  );
}

/** A small avatar with the name beside it, and the email cut short with a copy button. */
function CustomerIdentity({ customer }: { customer: Customer }) {
  const { t } = useTranslation("inbox");
  const emailId = useId();

  return (
    <div className="flex items-center gap-3 px-2.5 pb-2">
      <Avatar name={customer.name} size={40} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate text-sm font-semibold text-ink">{customer.name}</p>
        <div className="flex min-w-0 items-center gap-0.5">
          <span id={emailId} title={customer.email} className="min-w-0 truncate text-[13px] text-muted">
            {customer.email}
          </span>
          <CopyButton value={customer.email} valueElementId={emailId} label={t("details.copyEmail")} />
        </div>
      </div>
    </div>
  );
}

/** The "⋯" menu at the end of the card's heading. */
function CustomerMenu({ customer }: { customer: Customer }) {
  const { t } = useTranslation("inbox");
  const navigate = useNavigate();

  return (
    <Menu
      align="end"
      width={180}
      trigger={(props) => (
        <IconButton {...props} size="small" label={t("details.customerActions", { name: customer.name })}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </IconButton>
      )}
    >
      <MenuItem icon={<UserRound className="size-4" />} onSelect={() => navigate(`/people/customers/${customer.id}`)}>
        {t("details.viewCustomer")}
      </MenuItem>
    </Menu>
  );
}

function CustomerSkeleton() {
  return (
    <div className="flex items-center gap-3 px-2.5 pb-3" aria-busy="true">
      <Skeleton className="size-10 rounded-full" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  );
}

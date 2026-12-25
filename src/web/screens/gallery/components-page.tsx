import { useState, type ReactNode } from "react";
import type { Attachment } from "../../../shared/types";
import { useTranslation } from "react-i18next";
import { Bot, ChevronDown, Globe, Inbox, Info, Plus, Settings, ShieldCheck, Sparkles, Trash2, User, Users } from "lucide-react";
import { Button, ButtonLink, IconButton } from "../../components/button";
import { Callout } from "../../components/callout";
import { ChoiceGroup } from "../../components/choice-group";
import { FieldMessage, Textarea, TextInput } from "../../components/fields";
import { PropertyList, PropertyRow, PropertyTextRow } from "../../components/property-list";
import { SidebarCard, SidebarCardFootnote } from "../../components/sidebar-card";
import { MultiSelect, Select } from "../../components/select";
import { RowLink, Table, TableBody, TableHeader, TableRow, Td, Th } from "../../components/table";
import { Checkbox, Segmented, SelectionCheckbox, Switch, type SelectionState } from "../../components/toggles";
import { Avatar, Badge, PriorityBadge, StatusBadge, TagChip } from "../../components/badges";
import { RatingBadge } from "../../components/rating-badge";
import { ConfirmDialog, Modal } from "../../components/modal";
import { AttachmentList, AttachmentUpload } from "../../components/attachment";
import { ImageUpload } from "../../components/image-upload";
import { WorkspaceLogo } from "../../components/workspace-logo";
import { tokenColor } from "../../lib/token-color";
import { Menu, MenuDivider, MenuItem, MenuLabel } from "../../components/menu";
import { CopyField, DetailList, PageFrame, PageHeader, Panel } from "../../components/layout";
import { CopyButton } from "../../components/copy";
import { CodeBlock } from "../../components/code-block";
import { DisclosureRow } from "../../components/disclosure-row";
import { EmptyState, InlineMessage, SectionError, Skeleton, SkeletonRows, Spinner } from "../../components/states";
import { useToast } from "../../components/toast";
import { RichTextEditor } from "../../components/rich-text-editor";
import { FormattedText } from "../../components/formatted-text";
import { SwatchGroup } from "../../components/swatch-group";
import { Keys } from "../../components/keys";
import { ProgressRing } from "../../components/progress-ring";
import { ProgressBar } from "../../components/progress-bar";
import { AvailabilityPill, PresenceAvatar, PresenceDot, TeammatePresence, TypingIndicator } from "../../components/presence";
import { SectionLayout, SectionPage } from "../../components/section-layout";
import { SectionList } from "../../components/section-list";
import { ShortcutHint } from "../../shortcuts/shortcut-hint";
import { commandPalette } from "../../search/palette-state";

/**
 * Every shared component in each of its states. A new component or variant
 * gets its entry here in the same change, so the library stays visible.
 */
export function ComponentsPage() {
  const { t } = useTranslation("gallery");
  return (
    <PageFrame>
      <PageHeader title={t("title")} description={t("description")} />
      <ButtonsSection />
      <FieldsSection />
      <DropdownsSection />
      <EditorSection />
      <TogglesSection />
      <ChoicesSection />
      <TablesSection />
      <BadgesSection />
      <PresenceSection />
      <OverlaysSection />
      <AttachmentsSection />
      <KeyboardSection />
      <StatesSection />
      <LayoutSection />
    </PageFrame>
  );
}

/** The workspace logo on a brand-coloured strip, as the help centre's header shows it. */
function GalleryWorkspaceLogo({ logoUrl }: { logoUrl: string | null }) {
  const brandColor = tokenColor("ocean") ?? "";
  return (
    <span className="flex rounded-control p-3" style={{ backgroundColor: brandColor }}>
      <WorkspaceLogo name="Elegant Products" logoUrl={logoUrl} brandColor={brandColor} />
    </span>
  );
}

/** An image upload that keeps what it uploaded in the page, to try the control. */
function GalleryImageUpload() {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  return (
    <ImageUpload
      preview={<Avatar name="Sara Malik" photoUrl={photoUrl} square size={56} standalone />}
      hasImage={photoUrl !== null}
      types={["image/png", "image/jpeg", "image/webp"]}
      maxBytes={2 * 1024 * 1024}
      textKey="profile:photo"
      saving={false}
      saveError={null}
      onUploaded={setPhotoUrl}
      onRemove={() => setPhotoUrl(null)}
    />
  );
}

function Specimen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title}>
      <div className="flex flex-col gap-5">{children}</div>
    </Panel>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

function ButtonsSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.buttons")}>
      <Row label={t("labels.variants")}>
        <Button variant="primary">{t("sample.primary")}</Button>
        <Button>{t("sample.secondary")}</Button>
        <Button variant="ghost">{t("sample.ghost")}</Button>
        <Button variant="danger" icon={<Trash2 className="size-4" />}>
          {t("sample.danger")}
        </Button>
      </Row>
      <Row label={t("labels.small")}>
        <Button size="small" variant="primary">
          {t("sample.primary")}
        </Button>
        <Button size="small" icon={<Plus className="size-3.5" />}>
          {t("sample.secondary")}
        </Button>
        <Button size="small" variant="ghost" icon={<Sparkles className="size-4" />}>
          {t("sample.ghost")}
        </Button>
      </Row>
      <Row label={t("labels.pill")}>
        <Button variant="pill" icon={<ChevronDown className="size-3.5" aria-hidden="true" />}>
          {t("sample.updates")}
        </Button>
      </Row>
      <Row label={t("labels.loadingDisabled")}>
        <Button variant="primary" loading>
          {t("sample.saving")}
        </Button>
        <Button loading>{t("sample.saving")}</Button>
        <Button variant="primary" disabled>
          {t("sample.disabled")}
        </Button>
      </Row>
      <Row label={t("labels.buttonLinks")}>
        <ButtonLink to="/inbox" variant="primary" icon={<Inbox className="size-4" />}>
          {t("sample.internalLink")}
        </ButtonLink>
        <ButtonLink to="/inbox" size="small">
          {t("sample.internalLink")}
        </ButtonLink>
        <ButtonLink href="https://elegantsupport.ai" icon={<Globe className="size-4" />}>
          {t("sample.externalLink")}
        </ButtonLink>
      </Row>
      <Row label={t("labels.iconButtons")}>
        <IconButton label={t("sample.settings")}>
          <Settings className="size-4" />
        </IconButton>
        <IconButton label={t("sample.settings")} size="small">
          <Settings className="size-4" />
        </IconButton>
        <IconButton label={t("sample.inbox")} active>
          <Inbox className="size-4" />
        </IconButton>
        <IconButton label={t("sample.danger")} danger>
          <Trash2 className="size-4" />
        </IconButton>
      </Row>
    </Specimen>
  );
}

function FieldsSection() {
  const { t } = useTranslation("gallery");
  const [name, setName] = useState("Elegant Products");
  const [message, setMessage] = useState("");
  const [role, setRole] = useState<"agent" | "admin">("agent");
  return (
    <Specimen title={t("sections.fields")}>
      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
        <TextInput label={t("sample.workspaceName")} required value={name} onChange={(event) => setName(event.target.value)} maxLength={40} />
        <TextInput label={t("sample.email")} value="not-an-email" onChange={() => undefined} error={t("sample.emailError")} />
        <TextInput label={t("sample.withHint")} hint={t("sample.hint")} placeholder={t("sample.placeholder")} />
        <TextInput label={t("sample.disabled")} value="support@elegantproducts.ai" disabled onChange={() => undefined} />
        <Textarea label={t("sample.message")} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={300} rows={3} />
        <Textarea label={t("sample.withFooter")} footer={t("sample.footer")} placeholder={t("sample.placeholder")} rows={3} />
        <TextInput
          label={t("sample.withLabelAside")}
          labelAside={<span className="text-xs text-muted">{t("sample.labelAside")}</span>}
          placeholder={t("sample.placeholder")}
        />
      </div>
      <Row label={t("labels.imageUpload")}>
        <GalleryImageUpload />
      </Row>
      <Row label={t("labels.rowError")}>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <TextInput
              type="time"
              aria-label={t("sample.opens")}
              value="17:00"
              onChange={() => undefined}
              invalid
              aria-describedby="gallery-row-error-error"
              fieldClassName="w-32"
            />
            <TextInput
              type="time"
              aria-label={t("sample.closes")}
              value="09:00"
              onChange={() => undefined}
              invalid
              aria-describedby="gallery-row-error-error"
              fieldClassName="w-32"
            />
          </div>
          <FieldMessage id="gallery-row-error" error={t("sample.rowError")} />
        </div>
      </Row>
      <Row label={t("labels.compact")}>
        <TextInput search compact placeholder={t("sample.search")} aria-label={t("sample.search")} fieldClassName="w-64" />
        <Select
          compact
          aria-label={t("sample.role")}
          value={role}
          onChange={setRole}
          fieldClassName="w-36"
          options={[
            { value: "agent", label: t("sample.agent") },
            { value: "admin", label: t("sample.admin") },
          ]}
        />
        <Button size="small">{t("sample.secondary")}</Button>
      </Row>
    </Specimen>
  );
}

/** The list-row checkbox: off, part of the list ("some"), and on. Click to cycle. */
function SelectionSample() {
  const { t } = useTranslation("gallery");
  const [state, setState] = useState<SelectionState>("some");

  function cycle() {
    if (state === false) {
      setState("some");
    } else if (state === "some") {
      setState(true);
    } else {
      setState(false);
    }
  }

  return (
    <div className="-ml-2 flex items-center gap-1 text-[13px] text-muted">
      <SelectionCheckbox checked={state} label={t("sample.selectRow")} onToggle={cycle} />
      {t("sample.selectRowHint")}
    </div>
  );
}

function TogglesSection() {
  const { t } = useTranslation("gallery");
  const [checked, setChecked] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<"reply" | "note">("reply");
  return (
    <Specimen title={t("sections.toggles")}>
      <Checkbox checked={checked} onChange={setChecked} label={t("sample.checkbox")} description={t("sample.checkboxHint")} />
      <Checkbox checked={false} onChange={() => undefined} label={t("sample.disabled")} disabled />
      <Row label={t("labels.hiddenLabel")}>
        <Checkbox checked={checked} onChange={setChecked} label={t("sample.checkbox")} hideLabel />
      </Row>
      <SelectionSample />
      <Switch checked={enabled} onChange={setEnabled} label={t("sample.switch")} description={t("sample.switchHint")} />
      <Segmented
        label={t("sample.segmented")}
        value={mode}
        onChange={setMode}
        options={[
          { value: "reply", label: t("sample.reply") },
          { value: "note", label: t("sample.note") },
        ]}
      />
    </Specimen>
  );
}

type ModeChoice = "draft_only" | "resolve_simple";
type RegionChoice = "us" | "eu" | "uk";

function ChoicesSection() {
  const { t } = useTranslation("gallery");
  const [mode, setMode] = useState<ModeChoice>("draft_only");
  const [region, setRegion] = useState<RegionChoice | null>(null);
  const modeOptions = [
    { value: "draft_only" as const, label: t("sample.modeDraft"), description: t("sample.modeDraftHint") },
    { value: "resolve_simple" as const, label: t("sample.modeResolve"), description: t("sample.modeResolveHint") },
  ];
  const regionOptions = [
    { value: "us" as const, label: t("sample.regionUs"), description: t("sample.regionHint"), icon: <Globe className="size-4" /> },
    { value: "eu" as const, label: t("sample.regionEu"), description: t("sample.regionHint"), icon: <Globe className="size-4" /> },
    { value: "uk" as const, label: t("sample.regionUk"), description: t("sample.regionHint"), icon: <Globe className="size-4" /> },
  ];
  return (
    <Specimen title={t("sections.choices")}>
      <ChoiceGroup label={t("labels.choiceStack")} value={mode} options={modeOptions} onChange={setMode} />
      <ChoiceGroup
        label={t("labels.choiceGrid")}
        hint={t("sample.regionGroupHint")}
        required
        layout="grid"
        value={region}
        options={regionOptions}
        onChange={setRegion}
      />
      <ChoiceGroup label={t("labels.choiceError")} error={t("sample.regionError")} layout="grid" value={null} options={regionOptions} onChange={setRegion} />
    </Specimen>
  );
}

function TablesSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.tables")}>
      <Table caption={t("sections.tables")}>
        <TableHeader>
          <Th>{t("sample.columnCustomer")}</Th>
          <Th>{t("sample.columnCompany")}</Th>
          <Th align="right">{t("sample.columnTickets")}</Th>
          <Th>{t("sample.columnLastSeen")}</Th>
        </TableHeader>
        <TableBody>
          <TableRow linked>
            <Td>
              <RowLink to="/people/customers">Ava Brooks</RowLink>
            </Td>
            <Td>Divi Gallery</Td>
            <Td align="right" numeric>
              4
            </Td>
            <Td muted nowrap>
              {t("sample.twoHoursAgo")}
            </Td>
          </TableRow>
          <TableRow linked>
            <Td>
              <RowLink to="/people/customers">Noah Reyes</RowLink>
            </Td>
            <Td>{t("sample.noCompany")}</Td>
            <Td align="right" numeric>
              1
            </Td>
            <Td muted nowrap>
              {t("sample.yesterday")}
            </Td>
          </TableRow>
        </TableBody>
      </Table>
      <Table caption={t("labels.tablePlain")}>
        <TableHeader>
          <Th>{t("sample.columnCustomer")}</Th>
          <Th>
            <span className="sr-only">{t("sample.columnActions")}</span>
          </Th>
        </TableHeader>
        <TableBody>
          <TableRow>
            <Td>Mei Tanaka</Td>
            <Td align="right">
              <Button size="small" variant="danger">
                {t("sample.danger")}
              </Button>
            </Td>
          </TableRow>
          <TableRow pending>
            <Td>Daniel Ortiz</Td>
            <Td align="right">
              <Button size="small" variant="danger" loading>
                {t("sample.danger")}
              </Button>
            </Td>
          </TableRow>
        </TableBody>
      </Table>
    </Specimen>
  );
}

function BadgesSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.badges")}>
      <Row label={t("labels.tones")}>
        <Badge>{t("sample.neutral")}</Badge>
        <Badge tone="brand">{t("sample.brand")}</Badge>
        <Badge tone="success">{t("sample.success")}</Badge>
        <Badge tone="warn">{t("sample.warn")}</Badge>
        <Badge tone="danger">{t("sample.dangerTone")}</Badge>
        <Badge tone="info">{t("sample.info")}</Badge>
      </Row>
      <Row label={t("labels.ticket")}>
        <StatusBadge status="open" />
        <StatusBadge status="pending" />
        <StatusBadge status="closed" />
        <PriorityBadge priority="high" />
        <PriorityBadge priority="urgent" />
      </Row>
      <Row label={t("labels.ratings")}>
        <RatingBadge score="good" />
        <RatingBadge score="okay" />
        <RatingBadge score="bad" />
      </Row>
      <Row label={t("labels.tags")}>
        <TagChip name="Bug" color="claret" />
        <TagChip name="Licence" color="amber" />
        <TagChip name="WooCommerce" color="green" />
        <TagChip name="Feature request" color="blue" onRemove={() => undefined} removeLabel={t("sample.removeTag")} />
      </Row>
      <Row label={t("labels.avatars")}>
        <Avatar name="Sara Malik" standalone />
        <Avatar name="Daniel Ortiz" size={32} standalone />
        <Avatar name="Mei Tanaka" size={40} standalone />
        <Avatar name="AI" ai size={32} standalone />
        <Avatar name="Mei Tanaka" photoUrl="/demo-files/avatars/mei-tanaka.png" size={40} standalone />
        <Avatar name="Daniel Ortiz" photoUrl="/demo-files/missing-photo.jpg" size={40} standalone />
        <Avatar name="Sara Malik" square size={56} standalone />
        <Avatar name="Mei Tanaka" photoUrl="/demo-files/avatars/mei-tanaka.png" square size={56} standalone />
      </Row>
      <Row label={t("labels.workspaceLogos")}>
        <GalleryWorkspaceLogo logoUrl={null} />
        <GalleryWorkspaceLogo logoUrl="/favicon.svg" />
      </Row>
    </Specimen>
  );
}

function PresenceSection() {
  const { t, i18n } = useTranslation("gallery");
  const twoNames = new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(["Mei", "Daniel"]);
  return (
    <Specimen title={t("sections.presence")}>
      <Row label={t("labels.availabilityPill")}>
        <AvailabilityPill availability="online" />
        <AvailabilityPill availability="away" />
      </Row>
      <Row label={t("labels.presenceDots")}>
        <PresenceDot online />
        <PresenceDot online={false} />
        <PresenceAvatar name="Priya Nair" presence={{ online: true, label: t("common:availability.online") }} />
        <PresenceAvatar name="Mei Tanaka" presence={{ online: false, label: t("common:availability.away") }} />
        <PresenceAvatar name="Kwame Mensah" presence={null} unreadLabel={t("inbox:list.unread")} />
      </Row>
      <Row label={t("labels.typing")}>
        <TypingIndicator label={t("sample.typing")} />
      </Row>
      <Row label={t("labels.teammatePresence")}>
        <TeammatePresence
          people={[{ name: "Mei Tanaka", photoUrl: "/demo-files/avatars/mei-tanaka.png" }]}
          label={t("inbox:presence.viewing", { count: 1, names: "Mei" })}
          writing={false}
        />
        <TeammatePresence
          people={[
            { name: "Mei Tanaka", photoUrl: "/demo-files/avatars/mei-tanaka.png" },
            { name: "Daniel Ortiz", photoUrl: null },
          ]}
          label={t("inbox:presence.replying", { count: 2, names: twoNames })}
          writing
        />
      </Row>
    </Specimen>
  );
}

function OverlaysSection() {
  const { t } = useTranslation("gallery");
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <Specimen title={t("sections.overlays")}>
      <Row label={t("labels.overlays")}>
        <Button onClick={() => setModalOpen(true)}>{t("sample.openModal")}</Button>
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>
          {t("sample.openConfirm")}
        </Button>
        <Button onClick={() => showToast(t("sample.toast"))}>{t("sample.showToast")}</Button>
        <Menu
          trigger={(props) => (
            <Button {...props} size="small">
              {t("sample.openMenu")}
            </Button>
          )}
        >
          <MenuLabel>{t("sample.assignTo")}</MenuLabel>
          <MenuItem selected onSelect={() => undefined} icon={<Avatar name="Sara Malik" size={20} />}>
            Sara Malik
          </MenuItem>
          <MenuItem selected={false} onSelect={() => undefined} icon={<Avatar name="Mei Tanaka" size={20} />}>
            Mei Tanaka
          </MenuItem>
          <MenuDivider />
          <MenuItem danger onSelect={() => undefined} icon={<Trash2 className="size-4" />}>
            {t("sample.danger")}
          </MenuItem>
        </Menu>
      </Row>
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("sample.modalTitle")}
        description={t("sample.modalBody")}
        footer={
          <>
            <Button onClick={() => setModalOpen(false)}>{t("common:actions.cancel")}</Button>
            <Button variant="primary" onClick={() => setModalOpen(false)}>
              {t("common:actions.save")}
            </Button>
          </>
        }
      >
        <TextInput label={t("sample.workspaceName")} required defaultValue="Elegant Products" />
      </Modal>
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => setConfirmOpen(false)}
        title={t("sample.confirmTitle")}
        body={t("sample.confirmBody")}
        confirmLabel={t("common:actions.delete")}
        danger
      />
    </Specimen>
  );
}

/** The bundled demo files, one of each kind the viewer handles. */
const sampleAttachments: Attachment[] = [
  { id: "gal_1", fileName: "checkout-greyed-out.jpg", sizeBytes: 76_891, contentType: "image/jpeg", width: 1200, height: 650 },
  { id: "gal_2", fileName: "checkout-console.png", sizeBytes: 73_877, contentType: "image/png", width: 1200, height: 300 },
  { id: "gal_3", fileName: "invoice-EP-2026-0412.pdf", sizeBytes: 49_615, contentType: "application/pdf", width: null, height: null },
  { id: "gal_4", fileName: "debug.log", sizeBytes: 2_857, contentType: "text/plain", width: null, height: null },
  { id: "gal_5", fileName: "site-health-info.zip", sizeBytes: 509, contentType: "application/zip", width: null, height: null },
];

function AttachmentsSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.attachments")}>
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted">{t("labels.attachments")}</p>
        <AttachmentList attachments={sampleAttachments} />
      </div>
      <Row label={t("labels.attachmentUploads")}>
        <AttachmentUpload file={sampleAttachments[3]} status="uploading" progress={0.4} onRemove={() => undefined} onRetry={() => undefined} />
        <AttachmentUpload file={sampleAttachments[2]} status="failed" progress={0.5} onRemove={() => undefined} onRetry={() => undefined} />
        <AttachmentUpload file={sampleAttachments[0]} status="ready" progress={1} onRemove={() => undefined} onRetry={() => undefined} />
      </Row>
    </Specimen>
  );
}

function KeyboardSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.keyboard")}>
      <Row label={t("labels.keys")}>
        <Keys combo="mod+k" />
        <Keys combo="mod+shift+k" />
        <Keys combo="alt+arrowdown" />
        <Keys combo="mod+enter" />
        <Keys combo="escape" />
      </Row>
      <Row label={t("labels.shortcutHint")}>
        <Button icon={<Inbox className="size-4" aria-hidden="true" />}>
          {t("sample.inbox")}
          <ShortcutHint actionId="nav.inbox" forceVisible />
        </Button>
      </Row>
      <Row label={t("labels.palette")}>
        <Button onClick={commandPalette.open}>{t("sample.openPalette")}</Button>
      </Row>
    </Specimen>
  );
}

function StatesSection() {
  const { t } = useTranslation("gallery");
  return (
    <Specimen title={t("sections.states")}>
      <Row label={t("labels.loading")}>
        <Spinner />
        <Skeleton className="h-4 w-40" />
      </Row>
      <div className="rounded-panel border border-line">
        <SkeletonRows rows={2} />
      </div>
      <Row label={t("labels.progressRing")}>
        <ProgressRing done={0} total={6} size={36} label={t("sample.ringLabel", { done: 0, total: 6 })} />
        <ProgressRing done={2} total={6} size={36} label={t("sample.ringLabel", { done: 2, total: 6 })} />
        <ProgressRing done={6} total={6} size={36} label={t("sample.ringLabel", { done: 6, total: 6 })} />
        <span className="flex items-center gap-2 rounded-md bg-deep p-2">
          <ProgressRing done={3} total={6} size={18} onSidebar label={t("sample.ringLabel", { done: 3, total: 6 })} />
        </span>
      </Row>
      <Row label={t("labels.progressBar")}>
        <div className="flex w-full max-w-sm flex-col gap-3">
          <ProgressBar percent={0} label={t("sample.barLabel", { percent: 0 })} />
          <ProgressBar percent={40} label={t("sample.barLabel", { percent: 40 })} />
          <ProgressBar percent={100} label={t("sample.barLabel", { percent: 100 })} />
        </div>
      </Row>
      <SectionError what={t("sample.tickets")} onRetry={() => undefined} />
      <div className="rounded-panel border border-line">
        <EmptyState
          icon={<Inbox className="size-5" />}
          title={t("sample.emptyTitle")}
          body={t("sample.emptyBody")}
          action={<Button variant="primary">{t("sample.emptyAction")}</Button>}
        />
      </div>
      <Row label={t("labels.inline")}>
        <InlineMessage tone="error">{t("sample.inlineError")}</InlineMessage>
        <InlineMessage tone="success">{t("sample.inlineSuccess")}</InlineMessage>
        <InlineMessage tone="info">{t("sample.inlineInfo")}</InlineMessage>
      </Row>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted">{t("labels.callouts")}</p>
        <Callout tone="info" title={t("sample.calloutTitle")}>
          {t("sample.calloutInfo")}
        </Callout>
        <Callout tone="warn">{t("sample.calloutWarn")}</Callout>
        <Callout tone="success" title={t("sample.calloutTitle")}>
          {t("sample.calloutSuccess")}
        </Callout>
      </div>
    </Specimen>
  );
}

const sampleRequestBody = JSON.stringify({ type: "conversation.created", data: { conversation: { number: 1044, status: "open" } } }, null, 2);

function LayoutSection() {
  const { t } = useTranslation("gallery");
  const sampleSectionGroups = [
    {
      label: t("sample.sectionGroup"),
      links: [
        { to: "/dev/components", label: t("sample.sectionComponents") },
        { to: "/people/staff/agents", label: t("sample.sectionAgents"), icon: Users, count: 4 },
        { to: "/people/staff/teams", label: t("sample.sectionTeams") },
      ],
    },
  ];
  return (
    <Specimen title={t("sections.layout")}>
      <Row label={t("labels.sectionLayout")}>
        <div className="w-full">
          <SectionLayout title={t("sample.sectionTitle")} groups={sampleSectionGroups}>
            <SectionPage title={t("sample.sectionComponents")} description={t("sample.sectionDescription")}>
              <p className="text-muted">{t("sample.sectionBody")}</p>
            </SectionPage>
          </SectionLayout>
        </div>
      </Row>
      <Row label={t("labels.sectionList")}>
        <div className="w-full max-w-sm">
          <SectionList title={t("sample.sectionTitle")} groups={sampleSectionGroups} />
        </div>
      </Row>
      <CopyField label={t("sample.forwarding")} value="support@inbound.elegantproducts.ai" />
      <Row label={t("labels.copyButton")}>
        <span id="gallery-copy-email" className="text-[13px] text-muted">
          ava@divigallery.com
        </span>
        <CopyButton value="ava@divigallery.com" valueElementId="gallery-copy-email" label={t("inbox:details.copyEmail")} />
      </Row>
      <DetailList
        items={[
          { label: t("sample.email"), value: "ava@divigallery.com" },
          { label: t("sample.company"), value: "Divi Gallery" },
        ]}
      />
      <Row label={t("labels.disclosureRow")}>
        <ul className="w-full divide-y divide-line rounded-panel border border-line">
          <li>
            <DisclosureRow summary={t("sample.logRowOne")}>
              <CodeBlock label={t("sample.requestBody")} code={sampleRequestBody} />
            </DisclosureRow>
          </li>
          <li>
            <DisclosureRow summary={t("sample.logRowTwo")}>
              <CodeBlock label={t("sample.responseBody")} code="" emptyText={t("sample.emptyResponse")} />
            </DisclosureRow>
          </li>
        </ul>
      </Row>
      <Row label={t("labels.codeBlock")}>
        <div className="w-full">
          <CodeBlock label={t("sample.requestBody")} code={sampleRequestBody} />
        </div>
      </Row>
    </Specimen>
  );
}

function EditorSection() {
  const { t } = useTranslation("gallery");
  const [markdown, setMarkdown] = useState(
    "## Activate your licence\n\nGo to **ElegantForms → Licence** and paste your key.\n\n- Staging sites don't count\n- Multisite needs one activation",
  );
  const [swatch, setSwatch] = useState<"claret" | "ocean" | "green">("ocean");
  const [signature, setSignature] = useState("**{agent.name}**  \nSupport, [Elegant Products](https://elegantproducts.ai)");
  return (
    <Specimen title={t("sections.editor")}>
      <RichTextEditor label={t("sample.articleBody")} value={markdown} onChange={setMarkdown} hint={t("sample.editorHint")} />
      <RichTextEditor
        label={t("sample.emptyEditor")}
        value=""
        onChange={() => undefined}
        placeholder={t("sample.editorPlaceholder")}
        error={t("sample.editorError")}
        required
      />
      <RichTextEditor
        compact
        label={t("sample.compactEditor")}
        hint={t("sample.compactEditorHint")}
        value={signature}
        onChange={setSignature}
        variables={[{ token: "{agent.name}", label: t("sample.variableName") }]}
      />
      <Row label={t("labels.formattedText")}>
        <FormattedText markdown={signature} className="text-sm text-text" />
      </Row>
      <SwatchGroup
        label={t("sample.swatches")}
        value={swatch}
        onChange={setSwatch}
        swatches={[
          { value: "claret", label: "Claret", color: "var(--es-claret)" },
          { value: "ocean", label: "Ocean", color: "var(--es-ocean)" },
          { value: "green", label: "Green", color: "var(--es-green)" },
        ]}
      />
    </Specimen>
  );
}

function DropdownsSection() {
  const { t } = useTranslation("gallery");
  const [assignee, setAssignee] = useState<string | null>("sara");
  const [timezone, setTimezone] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>(["bug", "licence"]);
  const timezones = ["Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Asia/Karachi", "Asia/Tokyo", "Australia/Sydney"];
  return (
    <Specimen title={t("sections.dropdowns")}>
      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-2">
        <Select
          label={t("sample.assignTo")}
          value={assignee}
          onChange={setAssignee}
          options={[
            { value: "sara", label: "Sara Malik", icon: <User className="size-4" />, description: t("sample.owner") },
            { value: "mei", label: "Mei Tanaka", icon: <ShieldCheck className="size-4" />, description: t("sample.admin") },
            { value: "ai", label: t("sample.aiTeammate"), icon: <Bot className="size-4" />, description: t("sample.aiTeammateHint") },
          ]}
        />
        <Select
          label={t("sample.timezone")}
          hint={t("sample.searchHint")}
          placeholder={t("sample.chooseTimezone")}
          value={timezone}
          onChange={setTimezone}
          options={timezones.map((zone) => ({ value: zone, label: zone.replace("_", " ") }))}
        />
        <MultiSelect
          label={t("sample.tags")}
          values={tags}
          onChange={setTags}
          options={[
            { value: "bug", label: "Bug" },
            { value: "licence", label: "Licence" },
            { value: "refund", label: "Refund" },
            { value: "feature", label: "Feature request" },
            { value: "woo", label: "WooCommerce" },
            { value: "howto", label: "How-to" },
          ]}
        />
        <Select
          label={t("sample.withError")}
          required
          value={null}
          onChange={() => undefined}
          error={t("sample.chooseOne")}
          options={[{ value: "a", label: "Getting started" }]}
        />
        <Select label={t("sample.disabled")} disabled value="a" onChange={() => undefined} options={[{ value: "a", label: "Getting started" }]} />
      </div>
      <Row label={t("labels.propertyRows")}>
        <div className="w-72">
          <SidebarCard title={t("sample.cardTitle")} icon={<Info className="size-4" />} action={<Badge tone="success">{t("sample.success")}</Badge>}>
            <PropertyList>
              <Select
                variant="row"
                label={t("sample.assignTo")}
                value={assignee}
                onChange={setAssignee}
                options={[
                  { value: "sara", label: "Sara Malik", icon: <User className="size-4" /> },
                  { value: "mei", label: "Mei Tanaka", icon: <ShieldCheck className="size-4" /> },
                ]}
              />
              <PropertyRow label={t("labels.tags")}>
                <TagChip name="Bug" color="claret" onRemove={() => undefined} removeLabel={t("inbox:ticket.removeTag", { name: "Bug" })} />
              </PropertyRow>
              <PropertyTextRow label={t("sample.company")} value="Divi Gallery" />
            </PropertyList>
            <SidebarCardFootnote>{t("sample.cardFootnote")}</SidebarCardFootnote>
          </SidebarCard>
        </div>
      </Row>
    </Specimen>
  );
}

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, FolderOpen, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { KbCategory } from "../../../shared/types";
import { useDeleteKbCategory, useKbCategories, useReorderKbCategories } from "../../api/queries";
import { Button, IconButton } from "../../components/button";
import { EmptyCard } from "../../components/layout";
import { Menu, MenuDivider, MenuItem } from "../../components/menu";
import { ConfirmDialog } from "../../components/modal";
import { InlineMessage, SectionError, Skeleton } from "../../components/states";
import { useToast } from "../../components/toast";
import { cx } from "../../lib/cx";
import { formatNumber } from "../../lib/format";
import { useCan } from "../../lib/permissions";
import { movedIds } from "../../lib/reorder";
import { errorMessage } from "../../lib/validation";
import { CategoryModal } from "./category-modal";

interface CategoryListProps {
  selectedCategoryId: string | null;
  /** The knowledge base's address showing this category, or every article for null. */
  pathFor: (categoryId: string | null) => string;
}

/** What the open dialog is doing: adding a category, editing one, or confirming a delete. */
type CategoryDialog = { kind: "new" } | { kind: "edit"; category: KbCategory } | { kind: "delete"; category: KbCategory } | null;

/** The knowledge base's categories, with New category and, per category, Edit, Move up, Move down and Delete. */
export function CategoryList({ selectedCategoryId, pathFor }: CategoryListProps) {
  const { t } = useTranslation("kb");
  const navigate = useNavigate();
  const { showToast } = useToast();
  const canEdit = useCan("editKnowledgeBase");
  const categories = useKbCategories();
  const reorder = useReorderKbCategories();
  const deleteCategory = useDeleteKbCategory();
  const [dialog, setDialog] = useState<CategoryDialog>(null);

  function closeDialog() {
    setDialog(null);
    deleteCategory.reset();
  }

  function confirmDelete(category: KbCategory) {
    deleteCategory.mutate(category.id, {
      onSuccess: () => {
        showToast(t("categories.deleted", { name: category.name }));
        closeDialog();
        if (category.id === selectedCategoryId) {
          navigate(pathFor(null));
        }
      },
    });
  }

  const categoryList = categories.data ?? [];

  const dialogs = (
    <>
      {dialog?.kind === "new" || dialog?.kind === "edit" ? (
        <CategoryModal
          category={dialog.kind === "edit" ? dialog.category : null}
          existingCategories={categoryList}
          onClose={closeDialog}
          onSaved={(category) => {
            closeDialog();
            navigate(pathFor(category.id));
          }}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ConfirmDialog
          open
          onClose={closeDialog}
          onConfirm={() => confirmDelete(dialog.category)}
          title={t("categories.deleteTitle", { name: dialog.category.name })}
          body={t("categories.deleteBody")}
          confirmLabel={t("categories.deleteConfirm")}
          danger
          loading={deleteCategory.isPending}
          error={errorMessage(deleteCategory.error, t("common:states.saveFailed"))}
        />
      ) : null}
    </>
  );

  const newCategoryButton = canEdit ? (
    <Button variant="ghost" size="small" icon={<Plus className="size-4" aria-hidden="true" />} onClick={() => setDialog({ kind: "new" })}>
      {t("categories.new")}
    </Button>
  ) : null;

  if (categories.isPending) {
    return (
      <div className="flex flex-col gap-2 rounded-panel border border-line bg-surface p-3" aria-busy="true">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }
  if (categories.isError || !categories.data) {
    return <SectionError what={t("categories.what")} onRetry={() => void categories.refetch()} retrying={categories.isFetching} />;
  }
  if (categoryList.length === 0) {
    return (
      <>
        <EmptyCard
          icon={<FolderOpen className="size-5" />}
          title={t("categories.emptyTitle")}
          body={t("categories.emptyBody")}
          action={newCategoryButton}
          className="py-8"
        />
        {dialogs}
      </>
    );
  }

  let totalCount = 0;
  for (const category of categoryList) {
    totalCount += category.articleCount;
  }
  const reorderError = errorMessage(reorder.error, t("common:states.saveFailed"));

  return (
    <nav aria-label={t("categories.label")} className="rounded-panel border border-line bg-surface p-2">
      <ul className="flex flex-col gap-0.5">
        <li>
          <CategoryLink to={pathFor(null)} name={t("categories.all")} count={totalCount} selected={selectedCategoryId === null} />
        </li>
        {categoryList.map((category, index) => (
          <li key={category.id} className="flex items-center gap-1">
            <CategoryLink to={pathFor(category.id)} name={category.name} count={category.articleCount} selected={category.id === selectedCategoryId} />
            {canEdit ? (
              <CategoryMenu
                category={category}
                isFirst={index === 0}
                isLast={index === categoryList.length - 1}
                onEdit={() => setDialog({ kind: "edit", category })}
                onMove={(offset) => reorder.mutate(movedIds(categoryList, index, offset))}
                onDelete={() => setDialog({ kind: "delete", category })}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {reorderError ? (
        <div className="mt-1">
          <InlineMessage tone="error">{reorderError}</InlineMessage>
        </div>
      ) : null}
      {newCategoryButton ? <div className="mt-1 border-t border-line pt-1">{newCategoryButton}</div> : null}
      {dialogs}
    </nav>
  );
}

interface CategoryMenuProps {
  category: KbCategory;
  isFirst: boolean;
  isLast: boolean;
  onEdit: () => void;
  onMove: (offset: -1 | 1) => void;
  onDelete: () => void;
}

function CategoryMenu({ category, isFirst, isLast, onEdit, onMove, onDelete }: CategoryMenuProps) {
  const { t } = useTranslation("kb");

  return (
    <Menu
      align="end"
      width={200}
      trigger={(props) => (
        <IconButton {...props} size="small" label={t("categories.actions", { name: category.name })}>
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </IconButton>
      )}
    >
      <MenuItem icon={<Pencil className="size-4" aria-hidden="true" />} onSelect={onEdit}>
        {t("categories.edit")}
      </MenuItem>
      {isFirst ? null : (
        <MenuItem icon={<ArrowUp className="size-4" aria-hidden="true" />} onSelect={() => onMove(-1)}>
          {t("categories.moveUp")}
        </MenuItem>
      )}
      {isLast ? null : (
        <MenuItem icon={<ArrowDown className="size-4" aria-hidden="true" />} onSelect={() => onMove(1)}>
          {t("categories.moveDown")}
        </MenuItem>
      )}
      <MenuDivider />
      <MenuItem danger icon={<Trash2 className="size-4" aria-hidden="true" />} onSelect={onDelete}>
        {t("categories.delete")}
      </MenuItem>
    </Menu>
  );
}

function CategoryLink({ to, name, count, selected }: { to: string; name: string; count: number; selected: boolean }) {
  return (
    <Link
      to={to}
      aria-current={selected ? "true" : undefined}
      className={cx(
        "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-control px-3 py-2 text-sm transition-colors max-sm:min-h-10",
        selected ? "bg-brand-50 font-medium text-brand-ink" : "text-text hover:bg-sunken",
      )}
    >
      <span className="truncate">{name}</span>
      <span className="text-xs text-muted tabular-nums">{formatNumber(count)}</span>
    </Link>
  );
}

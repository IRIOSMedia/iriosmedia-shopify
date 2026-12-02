import { useMemo, useState } from "react";
import type { CategoryNode } from "../irios/storefront";

interface Props {
  tree: CategoryNode[];
  selected: number[];
  onChange: (ids: number[]) => void;
}

/** Ids of every collection under the marked ones: they are already covered, so they show as included. */
function includedIds(tree: CategoryNode[], marked: Set<number>): Set<number> {
  const included = new Set<number>();
  const visit = (nodes: CategoryNode[], inherited: boolean) => {
    for (const node of nodes) {
      if (inherited) {
        included.add(node.id);
      }
      visit(node.children, inherited || marked.has(node.id));
    }
  };
  visit(tree, false);
  return included;
}

function pathsTo(tree: CategoryNode[], matches: (node: CategoryNode) => boolean): Set<number> {
  const open = new Set<number>();
  const visit = (nodes: CategoryNode[]): boolean => {
    let found = false;
    for (const node of nodes) {
      const below = visit(node.children);
      if (below) {
        open.add(node.id);
      }
      found = found || below || matches(node);
    }
    return found;
  };
  visit(tree);
  return open;
}

function namesOf(tree: CategoryNode[], ids: Set<number>): string[] {
  const names: string[] = [];
  const visit = (nodes: CategoryNode[], parents: string[]) => {
    for (const node of nodes) {
      const path = [...parents, node.title];
      if (ids.has(node.id) && !names.includes(path.join(" > "))) {
        names.push(path.join(" > "));
      }
      visit(node.children, path);
    }
  };
  visit(tree, []);
  return names;
}

/**
 * Sensitive categories, chosen the same way in every IRIOS Media integration: a collapsed tree with a summary line,
 * each branch collapsible on its own, a search by name, and the collections under a marked one shown as included.
 * Only the collections marked by hand are saved.
 */
export function SensitiveCategories({ tree, selected, onChange }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState("");
  const marked = useMemo(() => new Set(selected), [selected]);
  const included = useMemo(() => includedIds(tree, marked), [tree, marked]);
  const initiallyOpen = useMemo(() => pathsTo(tree, (node) => marked.has(node.id)), [tree, marked]);
  const [toggled, setToggled] = useState<Record<number, boolean>>({});

  const term = search.trim().toLowerCase();
  const searchOpen = useMemo(
    () => (term ? pathsTo(tree, (node) => node.title.toLowerCase().includes(term)) : new Set<number>()),
    [tree, term],
  );

  const names = namesOf(tree, marked);
  const summary =
    names.length === 0
      ? "No sensitive categories"
      : `${names.length} ${names.length === 1 ? "category" : "categories"} marked: ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}`;

  const isOpen = (id: number) => (id in toggled ? toggled[id] : initiallyOpen.has(id)) || searchOpen.has(id);

  const toggle = (id: number, checked: boolean) => {
    const next = new Set(marked);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    onChange([...next]);
  };

  const render = (nodes: CategoryNode[]) => (
    <s-stack direction="block" gap="small-200">
      {nodes.map((node) => {
        const isIncluded = included.has(node.id);
        return (
          <s-stack key={node.id} direction="block" gap="small-200">
            <s-stack direction="inline" gap="small-200" alignItems="center">
              {node.children.length > 0 ? (
                <s-button
                  variant="tertiary"
                  icon={isOpen(node.id) ? "chevron-down" : "chevron-right"}
                  accessibilityLabel={`${isOpen(node.id) ? "Collapse" : "Expand"} ${node.title}`}
                  onClick={() => setToggled({ ...toggled, [node.id]: !isOpen(node.id) })}
                />
              ) : null}
              <s-checkbox
                label={node.title}
                checked={isIncluded || marked.has(node.id)}
                disabled={isIncluded}
                details={isIncluded ? "Included" : undefined}
                onChange={(event) => toggle(node.id, event.currentTarget.checked)}
              />
            </s-stack>
            {node.children.length > 0 && isOpen(node.id) ? (
              <s-box paddingInlineStart="large">{render(node.children)}</s-box>
            ) : null}
          </s-stack>
        );
      })}
    </s-stack>
  );

  return (
    <s-stack direction="block" gap="base">
      <s-stack direction="inline" gap="base" alignItems="center">
        <s-text>{summary}</s-text>
        <s-button variant="secondary" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Hide categories" : "Show categories"}
        </s-button>
      </s-stack>
      {expanded ? (
        tree.length === 0 ? (
          <s-paragraph>
            Your main menu has no links to collections. The categories are the collections linked from the menu with
            the handle main-menu.
          </s-paragraph>
        ) : (
          <s-stack direction="block" gap="base">
            <s-search-field
              label="Search categories"
              labelAccessibilityVisibility="exclusive"
              placeholder="Search categories"
              value={search}
              onInput={(event) => setSearch(event.currentTarget.value)}
            />
            {render(tree)}
          </s-stack>
        )
      ) : null}
    </s-stack>
  );
}

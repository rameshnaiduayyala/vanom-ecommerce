import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Tag,
  Search,
  Check,
  X,
} from "lucide-react";

/**
 * Normalizes either a nested categories array (`c.children`) or a flat list (`c.parentId`)
 * into a clean recursive tree plus a lookup map for breadcrumb labels.
 */
function buildCategoryTree(categories = []) {
  const byId = new Map();

  // First pass: register every unique node (including nested children if present)
  const registerNode = (node, fallbackParentId = null) => {
    if (!node?.id) return;
    const parentId = node.parentId ?? node.parent_id ?? fallbackParentId ?? null;
    if (!byId.has(node.id)) {
      byId.set(node.id, {
        ...node,
        parentId,
        children: [],
      });
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        registerNode(child, node.id);
      }
    }
  };

  for (const cat of categories) {
    registerNode(cat, null);
  }

  // Second pass: link children to parents
  const roots = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId) && node.parentId !== node.id) {
      byId.get(node.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  // Sort alphabetically at every level
  const sortRecursive = (list) => {
    list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    for (const item of list) {
      if (item.children.length > 0) sortRecursive(item.children);
    }
  };
  sortRecursive(roots);

  // Build breadcrumb path map (id -> "Parent › Child › Subchild")
  const pathMap = new Map();
  const buildPaths = (list, trail = []) => {
    for (const item of list) {
      const nextTrail = [...trail, item.name];
      pathMap.set(item.id, nextTrail);
      if (item.children.length > 0) buildPaths(item.children, nextTrail);
    }
  };
  buildPaths(roots);

  return { roots, byId, pathMap };
}

function filterTree(nodes, query) {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const result = [];
  for (const node of nodes) {
    const filteredChildren = filterTree(node.children || [], query);
    const selfMatches = String(node.name || "").toLowerCase().includes(q);
    if (selfMatches || filteredChildren.length > 0) {
      result.push({
        ...node,
        children: selfMatches ? node.children : filteredChildren,
      });
    }
  }
  return result;
}

function TreeNode({
  node,
  depth = 0,
  selectedId,
  expandedIds,
  onToggleExpand,
  onSelect,
  forceExpand,
}) {
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const isExpanded = forceExpand || expandedIds.has(node.id);
  const isSelected = selectedId === node.id;

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer group ${
          isSelected
            ? "bg-[#006B3C] text-white font-bold shadow-2xs"
            : depth === 0
            ? "text-slate-900 font-bold hover:bg-emerald-50/70"
            : "text-slate-700 font-medium hover:bg-slate-100/80"
        }`}
        onClick={() => onSelect(node.id)}
      >
        {/* Expand / Collapse button for parent nodes */}
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(node.id);
            }}
            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isSelected
                ? "hover:bg-white/20 text-white"
                : "hover:bg-slate-200/70 text-slate-500"
            }`}
            title={isExpanded ? "Collapse" : "Expand"}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        ) : (
          <span className="w-5 h-5 shrink-0 flex items-center justify-center">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isSelected ? "bg-white" : "bg-slate-300"
              }`}
            />
          </span>
        )}

        {/* Icon */}
        {hasChildren ? (
          isExpanded ? (
            <FolderOpen
              className={`w-3.5 h-3.5 shrink-0 ${
                isSelected ? "text-white" : "text-[#006B3C]"
              }`}
            />
          ) : (
            <Folder
              className={`w-3.5 h-3.5 shrink-0 ${
                isSelected ? "text-white" : "text-[#006B3C]"
              }`}
            />
          )
        ) : (
          <Tag
            className={`w-3.5 h-3.5 shrink-0 ${
              isSelected ? "text-white" : "text-slate-400"
            }`}
          />
        )}

        {/* Name */}
        <span className="truncate flex-1">{node.name}</span>

        {/* Child count pill */}
        {hasChildren && (
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
              isSelected
                ? "bg-white/20 text-white"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {node.children.length}
          </span>
        )}

        {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
      </div>

      {/* Recursive Children with visual tree guide line */}
      {hasChildren && isExpanded && (
        <div className="ml-4 pl-2.5 border-l-2 border-emerald-200/80 space-y-0.5 mt-0.5 mb-1">
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              expandedIds={expandedIds}
              onToggleExpand={onToggleExpand}
              onSelect={onSelect}
              forceExpand={forceExpand}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function CategoryTreeSelect({
  categories = [],
  value = "",
  onChange,
  placeholder = "Select category...",
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  const { roots, pathMap } = useMemo(
    () => buildCategoryTree(categories),
    [categories]
  );

  // Start with all parent categories expanded for clear tree visibility
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  useEffect(() => {
    const allParents = new Set();
    const collect = (list) => {
      for (const n of list) {
        if (n.children && n.children.length > 0) {
          allParents.add(n.id);
          collect(n.children);
        }
      }
    };
    collect(roots);
    setExpandedIds(allParents);
  }, [roots]);

  // Outside click & Escape handler
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setSearch("");
    }
  }, [open]);

  const filteredRoots = useMemo(
    () => filterTree(roots, search.trim()),
    [roots, search]
  );

  const selectedTrail = value ? pathMap.get(value) : null;

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelect = (id) => {
    onChange?.(id);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full px-3 py-2 text-left text-xs sm:text-sm bg-slate-50/50 border rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer ${
          open
            ? "border-[#006B3C] bg-white ring-2 ring-[#006B3C]/15"
            : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-1.5">
          {selectedTrail ? (
            <span className="truncate font-medium text-slate-900">
              {selectedTrail.map((part, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && (
                    <span className="mx-1 text-slate-400 font-normal">›</span>
                  )}
                  <span
                    className={
                      idx === selectedTrail.length - 1
                        ? "font-bold text-[#006B3C]"
                        : "text-slate-600"
                    }
                  >
                    {part}
                  </span>
                </React.Fragment>
              ))}
            </span>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180 text-[#006B3C]" : ""
          }`}
        />
      </button>

      {/* Dropdown Tree Popover */}
      {open && (
        <div className="absolute left-0 right-0 sm:right-auto sm:min-w-[320px] top-full mt-1.5 z-50 bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Search Input */}
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search parent or child category..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#006B3C] text-slate-800 placeholder:text-slate-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Tree List */}
          <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
            {filteredRoots.length > 0 ? (
              filteredRoots.map((node) => (
                <TreeNode
                  key={node.id}
                  node={node}
                  depth={0}
                  selectedId={value}
                  expandedIds={expandedIds}
                  onToggleExpand={toggleExpand}
                  onSelect={handleSelect}
                  forceExpand={Boolean(search.trim())}
                />
              ))
            ) : (
              <p className="text-center text-xs text-slate-400 py-6">
                No categories match &ldquo;{search}&rdquo;
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default CategoryTreeSelect;

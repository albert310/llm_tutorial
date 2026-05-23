"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { LearningPlanNode } from "@/lib/learning-plan/schema";

function LearningPlanSidebarTreeNode({ node, depth }: { node: LearningPlanNode; depth: number }) {
  const [isExpanded, setIsExpanded] = useState(depth < 1);
  const hasChildren = node.children.length > 0;

  return (
    <li className="sidebar-plan-tree-node">
      <button
        className={`sidebar-plan-tree-row ${hasChildren ? "" : "is-leaf"}`}
        type="button"
        onClick={() => {
          if (hasChildren) {
            setIsExpanded((current) => !current);
          }
        }}
        aria-expanded={hasChildren ? isExpanded : undefined}
      >
        <span className={`sidebar-plan-tree-chevron ${isExpanded ? "is-expanded" : ""}`}>
          {hasChildren ? <ChevronRight size={15} /> : null}
        </span>
        <span className="sidebar-plan-tree-label">{node.title}</span>
      </button>
      {hasChildren && isExpanded ? (
        <ol className="sidebar-plan-tree-list">
          {node.children.map((childNode) => (
            <LearningPlanSidebarTreeNode key={childNode.id} node={childNode} depth={depth + 1} />
          ))}
        </ol>
      ) : null}
    </li>
  );
}

export function LearningPlanSidebarTree({ nodes }: { nodes: LearningPlanNode[] }) {
  return (
    <ol className="sidebar-plan-tree-list">
      {nodes.map((node) => (
        <LearningPlanSidebarTreeNode key={node.id} node={node} depth={0} />
      ))}
    </ol>
  );
}

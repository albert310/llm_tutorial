"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { LearningPlan, LearningPlanNode } from "@/lib/learning-plan/schema";

function LearningPlanTreeNode({ node }: { node: LearningPlanNode }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const hasChildren = node.children.length > 0;

  return (
    <li className={`learning-plan-node ${isExpanded ? "is-expanded" : ""}`}>
      <div className="learning-plan-node-card">
        <button
          className="learning-plan-node-toggle"
          type="button"
          onClick={() => setIsExpanded((current) => !current)}
          aria-expanded={isExpanded}
        >
          <span className={`learning-plan-node-chevron ${isExpanded ? "is-expanded" : ""}`}>
            <ChevronRight size={16} />
          </span>
          <h3>{node.title}</h3>
        </button>
        <div className={`learning-plan-node-body ${isExpanded ? "is-expanded" : ""}`}>
          <div className="learning-plan-node-content">
            <p>{node.learningGoal}</p>
            {hasChildren ? <LearningPlanTree nodes={node.children} /> : null}
          </div>
        </div>
      </div>
    </li>
  );
}

function LearningPlanTree({ nodes }: { nodes: LearningPlanNode[] }) {
  return (
    <ol className="learning-plan-tree">
      {nodes.map((node) => (
        <LearningPlanTreeNode key={node.id} node={node} />
      ))}
    </ol>
  );
}

type LearningPlanViewProps = {
  plan: LearningPlan;
  isSaved: boolean;
  isSaving: boolean;
  onConfirm: () => void;
};

export function LearningPlanView({
  plan,
  isSaved,
  isSaving,
  onConfirm
}: LearningPlanViewProps) {
  return (
    <article className="learning-plan-card">
      <header className="learning-plan-card-header">
        <h2>{plan.title}</h2>
        <p>{plan.summary}</p>
      </header>
      <LearningPlanTree nodes={plan.parts} />
      <footer className="learning-plan-card-footer">
        <button
          className={`learning-plan-confirm ${isSaved ? "is-saved" : ""}`}
          type="button"
          onClick={onConfirm}
          disabled={isSaved || isSaving}
        >
          {isSaved ? "已保存" : isSaving ? "保存中" : "确认"}
        </button>
      </footer>
    </article>
  );
}

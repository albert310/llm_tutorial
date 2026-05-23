"use client";

import type { CSSProperties, TransitionEvent } from "react";
import { useEffect, useRef, useState } from "react";

const PARAGRAPH_TAIL_WIDTHS = [84, 58, 72, 46, 78, 54, 90, 66];

const INITIAL_APPEND_INTERVAL_MS = 240;
const STREAM_APPEND_INTERVAL_MS = 240;
const PARAGRAPH_PAUSE_MS = 640;
const ENTER_DURATION_MS = 520;

type ResearchLine = {
  id: number;
  width: number;
  isEntering: boolean;
};

type LearningPlanResearchPreviewProps = {
  ariaLabel?: string;
  title?: string;
};

function getRandomParagraphLineCount() {
  return 3 + Math.floor(Math.random() * 5);
}

export function LearningPlanResearchPreview({
  ariaLabel = "正在规划学习计划",
  title = "正在生成学习计划"
}: LearningPlanResearchPreviewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const nextLineIdRef = useRef(0);
  const nextTailWidthIndexRef = useRef(1);
  const enteringTimeoutsRef = useRef<number[]>([]);
  const schedulerRef = useRef<number | null>(null);

  const [visibleLineCount, setVisibleLineCount] = useState(12);
  const [lineStep, setLineStep] = useState(12);
  const [lines, setLines] = useState<ResearchLine[]>([]);
  const [isShifting, setIsShifting] = useState(false);
  const [isParagraphPaused, setIsParagraphPaused] = useState(false);
  const [shiftLineCount, setShiftLineCount] = useState(0);
  const [paragraphLineTarget, setParagraphLineTarget] = useState(getRandomParagraphLineCount);
  const [paragraphLineCount, setParagraphLineCount] = useState(0);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) {
      return;
    }

    const measure = () => {
      const measureElement = measureRef.current;
      if (!measureElement || measureElement.children.length < 2) {
        return;
      }

      const firstLine = measureElement.children[0] as HTMLElement;
      const secondLine = measureElement.children[1] as HTMLElement;
      const firstRect = firstLine.getBoundingClientRect();
      const secondRect = secondLine.getBoundingClientRect();
      const step = secondRect.top - firstRect.top;
      const lineGap = Math.max(0, step - firstRect.height);
      const viewportHeight = element.clientHeight;

      if (step <= 0 || viewportHeight <= 0) {
        return;
      }

      const nextVisibleLineCount = Math.max(1, Math.floor((viewportHeight + lineGap) / step));
      setLineStep(step);
      setVisibleLineCount(nextVisibleLineCount);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    nextLineIdRef.current = 0;
    nextTailWidthIndexRef.current = 1;
    setLines([]);
    setIsShifting(false);
    setIsParagraphPaused(false);
    setShiftLineCount(0);
    setParagraphLineTarget(getRandomParagraphLineCount());
    setParagraphLineCount(0);

    for (const timeoutId of enteringTimeoutsRef.current) {
      window.clearTimeout(timeoutId);
    }
    enteringTimeoutsRef.current = [];

    if (schedulerRef.current !== null) {
      window.clearTimeout(schedulerRef.current);
      schedulerRef.current = null;
    }
  }, [visibleLineCount]);

  useEffect(() => {
    return () => {
      if (schedulerRef.current !== null) {
        window.clearTimeout(schedulerRef.current);
      }

      for (const timeoutId of enteringTimeoutsRef.current) {
        window.clearTimeout(timeoutId);
      }
    };
  }, []);

  useEffect(() => {
    const schedule = (callback: () => void, delay: number) => {
      schedulerRef.current = window.setTimeout(callback, delay);

      return () => {
        if (schedulerRef.current !== null) {
          window.clearTimeout(schedulerRef.current);
          schedulerRef.current = null;
        }
      };
    };

    const startNextParagraph = () => {
      setIsParagraphPaused(false);
      setParagraphLineTarget(getRandomParagraphLineCount());
      setParagraphLineCount(0);
    };

    if (isParagraphPaused) {
      return schedule(() => {
        startNextParagraph();
      }, PARAGRAPH_PAUSE_MS);
    }

    const appendLine = (isEntering: boolean) => {
      const id = nextLineIdRef.current;
      nextLineIdRef.current += 1;

      const nextLineIndexInParagraph = paragraphLineCount + 1;
      const isTailLine = nextLineIndexInParagraph === paragraphLineTarget;
      const width = isTailLine
        ? PARAGRAPH_TAIL_WIDTHS[nextTailWidthIndexRef.current % PARAGRAPH_TAIL_WIDTHS.length]
        : 100;

      if (isTailLine) {
        nextTailWidthIndexRef.current += 1;
      }

      setLines((current) => [...current, { id, width, isEntering }]);
      setParagraphLineCount((current) => current + 1);

      if (!isEntering) {
        return;
      }

      const timeoutId = window.setTimeout(() => {
        setLines((current) =>
          current.map((line) => (line.id === id ? { ...line, isEntering: false } : line))
        );
      }, ENTER_DURATION_MS);

      enteringTimeoutsRef.current.push(timeoutId);
    };

    if (paragraphLineCount < paragraphLineTarget) {
      return schedule(() => {
        appendLine(true);
      }, lines.length === 0 ? INITIAL_APPEND_INTERVAL_MS : STREAM_APPEND_INTERVAL_MS);
    }

    const occupiedRatio = visibleLineCount > 0 ? lines.length / visibleLineCount : 0;
    if (!isShifting && occupiedRatio > 0.75) {
      setShiftLineCount(Math.max(1, Math.floor(visibleLineCount / 2)));
      setIsShifting(true);
      return;
    }

    setIsParagraphPaused(true);
  }, [
    isParagraphPaused,
    isShifting,
    lines.length,
    paragraphLineCount,
    paragraphLineTarget,
    visibleLineCount
  ]);

  function handleTrackTransitionEnd(event: TransitionEvent<HTMLDivElement>) {
    if (!isShifting || event.propertyName !== "transform") {
      return;
    }

    setLines((current) => current.slice(shiftLineCount));
    setIsShifting(false);
    setIsParagraphPaused(true);
    setShiftLineCount(0);
    setParagraphLineCount(paragraphLineTarget);
  }

  return (
    <div className="learning-plan-research" aria-label={ariaLabel} role="status">
      <div className="learning-plan-research-card" aria-hidden="true">
        <div className="learning-plan-research-label">
          <span>{title}</span>
          <span className="learning-plan-thinking-dots">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="learning-plan-research-body">
          <div className="learning-plan-research-viewport" ref={viewportRef}>
            <div className="learning-plan-research-measure" ref={measureRef} aria-hidden="true">
              <i />
              <i />
            </div>
            <div
              className={`learning-plan-research-track ${isShifting ? "is-shifting" : ""}`}
              onTransitionEnd={handleTrackTransitionEnd}
              style={
                {
                  "--research-track-shift": `${shiftLineCount * lineStep}px`
                } as CSSProperties
              }
            >
              {lines.map((line) => (
                <i
                  className={`learning-plan-research-line ${line.isEntering ? "is-entering" : ""}`}
                  key={line.id}
                  style={
                    {
                      "--line-width": `${line.width}%`
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

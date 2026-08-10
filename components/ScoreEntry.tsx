"use client";

import { useEffect, useState } from "react";
import type { ClientRubric, Evaluation } from "@/lib/types";

/**
 * Renders whatever the rubric declares. There is no list of criterion names
 * anywhere in this file — add "pronunciation" to config/prompts/evaluation.md
 * and it shows up here on its own.
 */
export default function ScoreEntry({
  rubric,
  evaluation,
}: {
  rubric: ClientRubric;
  evaluation: Evaluation;
}) {
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setFilled(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const { min, max } = rubric.scale;
  const overallValue = evaluation.overall?.value;

  return (
    <section className="entry">
      <div className="entry-head">
        {rubric.overall && overallValue !== undefined ? (
          <>
            <h2 className="entry-headword">{String(overallValue)}</h2>
            <span className="ipa">/{rubric.overall.label.toLowerCase()}/</span>
          </>
        ) : (
          <h2 className="entry-headword">{evaluation.total}</h2>
        )}
        <span className="entry-total">{evaluation.total} / 100</span>
      </div>

      <ol className="senses">
        {rubric.criteria.map((c, i) => {
          const score = evaluation.scores[c.key];
          if (score === undefined) return null;
          const pct = ((score - min) / (max - min)) * 100;
          return (
            <li key={c.key} className="sense">
              <span className="sense-num">{i + 1}</span>
              <div>
                <div className="sense-head">
                  <span className="sense-label">{c.label}</span>
                  <span className="sense-score">
                    {score} / {max}
                  </span>
                </div>
                {evaluation.notes[c.key] ? (
                  <p className="sense-note">{evaluation.notes[c.key]}</p>
                ) : null}
                <div
                  className="bar"
                  role="meter"
                  aria-valuenow={score}
                  aria-valuemin={min}
                  aria-valuemax={max}
                  aria-label={c.label}
                >
                  <div className="bar-fill" style={{ width: filled ? `${pct}%` : 0 }} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {rubric.fields.map((f) => {
        const value = evaluation.fields[f.key];
        if (value === undefined || value === null) return null;
        if (Array.isArray(value) && value.length === 0) return null;
        if (typeof value === "string" && !value.trim()) return null;

        return (
          <div key={f.key} className="field-block">
            <span className="label">{f.label}</span>
            {Array.isArray(value) ? (
              <ul className="field-list">
                {value.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            ) : f.key === "corrected" ? (
              <p className="quotation">{String(value)}</p>
            ) : (
              <p style={{ margin: "6px 0 0" }}>{String(value)}</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

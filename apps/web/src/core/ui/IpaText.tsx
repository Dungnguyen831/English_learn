import type { ConnectedSpeechFeature } from "@english-learn/domain";
import { PHENOMENON_LABELS } from "../lib/labels";
import styles from "./IpaText.module.css";

interface IpaTextProps {
  children: string;
  pill?: boolean;
  className?: string;
}

export function IpaText({ children, pill = false, className = "" }: IpaTextProps) {
  return (
    <span
      lang="en"
      className={`${styles.ipa} ${pill ? styles.pill : ""} ${className}`.trim()}
    >
      {children}
    </span>
  );
}

interface ConnectedSpeechArcProps {
  feature: ConnectedSpeechFeature;
}

export function ConnectedSpeechArc({ feature }: ConnectedSpeechArcProps) {
  const words = feature.writtenForm.split(/\s+/).filter(Boolean);
  const label = PHENOMENON_LABELS[feature.phenomenon]?.short ?? feature.phenomenon;

  return (
    <article className={styles.bridgeCard}>
      <div className={styles.bridgeHeader}>
        <span className={styles.spokenWords} lang="en">
          {words.map((word, idx) => (
            <span key={`${feature.id}-${idx}`}>
              {word}
              {idx < words.length - 1 ? (
                <span className={styles.arc} aria-hidden="true">
                  {" "}
                  ‿{" "}
                </span>
              ) : null}
            </span>
          ))}
        </span>
        <IpaText pill>{feature.ipaSpoken}</IpaText>
        <span className={styles.approx} lang="en">
          ≈ &ldquo;{feature.spokenApprox}&rdquo;
        </span>
        <span className={styles.tag}>{label}</span>
      </div>
      <p className={styles.explanation}>{feature.explanationVi}</p>
    </article>
  );
}

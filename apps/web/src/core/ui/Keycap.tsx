import styles from "./Keycap.module.css";

interface KeycapProps {
  children: string;
  subtle?: boolean;
  onPrimary?: boolean;
  hideOnTouch?: boolean;
  className?: string;
}

export function Keycap({
  children,
  subtle = false,
  onPrimary = false,
  hideOnTouch = true,
  className = "",
}: KeycapProps) {
  return (
    <kbd
      className={`${styles.keycap} ${subtle ? styles.subtle : ""} ${
        onPrimary ? styles.onPrimary : ""
      } ${hideOnTouch ? styles.hideOnTouch : ""} ${className}`.trim()}
    >
      {children}
    </kbd>
  );
}

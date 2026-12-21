import React from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";

/**
 * Shared look for booking emails: minimal white card on a soft canvas, a
 * small brand mark, big tight headline, and table-based rows (flexbox is
 * ignored by Outlook and many webmail clients).
 */

export const FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', 'Segoe UI', Inter, Roboto, Arial, sans-serif";
export const MONO = "'SF Mono', 'SFMono-Regular', Menlo, Consolas, monospace";

/** Pick black or white text so it stays readable on any brand colour. */
export function readableOn(hex: string): string {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  let h = m[1];
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#0a0a0a" : "#ffffff";
}

/** Skedjual emails are black and white only, so a business brand colour is ignored. */
export function safeColor(_hex?: string, _fallback?: string): string {
  return "#0a0a0a";
}

/** Light brand colours (pale yellow etc.) vanish as text on white; fall back to ink. */
export function inkOrBrand(color: string): string {
  return readableOn(color) === "#0a0a0a" ? "#0a0a0a" : color;
}

export const EmailShell = ({
  preview,
  brandColor,
  businessName,
  title,
  subtitle,
  children,
  footer,
}: {
  preview: string;
  brandColor: string;
  businessName: string;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer: React.ReactNode;
}) => {
  const initial = (businessName.trim()[0] || "S").toUpperCase();
  return (
    <Html lang="en" dir="ltr">
      <Head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.outer}>
          <Section style={styles.card}>
            <Row>
              <Column style={{ width: "36px", verticalAlign: "middle" }}>
                <div
                  style={{
                    ...styles.mark,
                    backgroundColor: brandColor,
                    color: readableOn(brandColor),
                  }}
                >
                  {initial}
                </div>
              </Column>
              <Column style={{ verticalAlign: "middle" }}>
                <Text style={styles.brandName}>{businessName}</Text>
              </Column>
            </Row>
            <Text style={styles.title}>{title}</Text>
            {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            {children}
          </Section>
          <Section style={styles.footerWrap}>{footer}</Section>
        </Container>
      </Body>
    </Html>
  );
};

/** Minimal label / value rows with hairlines. */
export const DetailList = ({
  items,
}: {
  items: Array<[string, string | undefined | null | false]>;
}) => {
  const rows = items.filter((i): i is [string, string] => !!i[1]);
  return (
    <Section style={{ marginTop: "28px" }}>
      {rows.map(([label, value]) => (
        <Row key={label} style={styles.detailRow}>
          <Column style={styles.detailLabel}>{label}</Column>
          <Column style={styles.detailValue}>{value}</Column>
        </Row>
      ))}
    </Section>
  );
};

/** Filled pill + optional outline pill, side by side. */
export const ActionRow = ({
  primary,
  secondary,
  color,
}: {
  primary?: { href: string; label: string };
  secondary?: { href: string; label: string };
  color: string;
}) => {
  if (!primary && !secondary) return null;
  const filled = primary && (
    <Button
      href={primary.href}
      style={{
        ...styles.pill,
        backgroundColor: color,
        color: readableOn(color),
        border: `1px solid ${color}`,
      }}
    >
      {primary.label}
    </Button>
  );
  const outline = secondary && (
    <Button href={secondary.href} style={{ ...styles.pill, ...styles.pillOutline }}>
      {secondary.label}
    </Button>
  );
  return (
    <Section style={{ marginTop: "28px" }}>
      {filled && outline ? (
        <Row>
          <Column style={{ width: "58%", paddingRight: "6px" }}>{filled}</Column>
          <Column style={{ width: "42%", paddingLeft: "6px" }}>{outline}</Column>
        </Row>
      ) : (
        filled || outline
      )}
    </Section>
  );
};

export const styles = {
  body: { backgroundColor: "#f4f4f5", fontFamily: FONT, margin: 0, padding: "40px 0" },
  outer: { maxWidth: "520px", width: "100%", padding: "0 12px" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: "24px",
    padding: "36px 36px 36px",
    border: "1px solid #ececee",
  },
  mark: {
    width: "28px",
    height: "28px",
    lineHeight: "28px",
    borderRadius: "8px",
    textAlign: "center" as const,
    fontSize: "14px",
    fontWeight: 700,
  },
  brandName: { fontSize: "14px", fontWeight: 600, color: "#0a0a0a", margin: 0 },
  title: {
    fontSize: "32px",
    lineHeight: "38px",
    fontWeight: 700,
    letterSpacing: "-0.03em",
    color: "#0a0a0a",
    margin: "32px 0 0",
  },
  subtitle: { fontSize: "16px", lineHeight: "24px", color: "#71717a", margin: "10px 0 0" },
  text: { fontSize: "15px", lineHeight: "24px", color: "#3f3f46", margin: "0 0 12px" },
  detailRow: { borderTop: "1px solid #f0f0f2" },
  detailLabel: {
    fontSize: "13px",
    color: "#a1a1aa",
    padding: "13px 12px 13px 0",
    width: "34%",
    verticalAlign: "top" as const,
  },
  detailValue: {
    fontSize: "14px",
    color: "#0a0a0a",
    fontWeight: 500,
    padding: "13px 0",
    textAlign: "right" as const,
    verticalAlign: "top" as const,
    wordBreak: "break-word" as const,
  },
  pill: {
    display: "block",
    boxSizing: "border-box" as const,
    width: "100%",
    textAlign: "center" as const,
    fontSize: "15px",
    fontWeight: 600,
    borderRadius: "999px",
    padding: "14px 18px",
    textDecoration: "none",
  },
  pillOutline: { backgroundColor: "#ffffff", color: "#0a0a0a", border: "1px solid #e4e4e7" },
  footerWrap: { padding: "24px 24px 0", textAlign: "center" as const },
  footer: { fontSize: "12px", lineHeight: "18px", color: "#a1a1aa", margin: "0 0 4px" },
};

/** How the customer reaches the business (the emails themselves come from a no-reply address). */
export const ContactLine = ({ businessName, email }: { businessName: string; email?: string }) =>
  email ? (
    <Text style={{ ...styles.subtitle, fontSize: "14px", margin: "24px 0 0", textAlign: "center" }}>
      Questions? Contact {businessName} at{" "}
      <Link href={`mailto:${email}`} style={{ color: "#0a0a0a", textDecoration: "underline" }}>
        {email}
      </Link>
    </Text>
  ) : null;

/** Soft grey box for free text the sender wrote (messages, notes). */
export const NoteBox = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <Section
    style={{
      backgroundColor: "#f4f4f5",
      borderRadius: "14px",
      padding: "14px 18px",
      marginTop: "20px",
    }}
  >
    <Text
      style={{
        fontSize: "11px",
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color: "#71717a",
        fontWeight: 600,
        margin: "0 0 4px",
      }}
    >
      {label}
    </Text>
    <Text
      style={{
        fontSize: "14px",
        lineHeight: "22px",
        color: "#27272a",
        margin: 0,
        whiteSpace: "pre-wrap",
      }}
    >
      {children}
    </Text>
  </Section>
);

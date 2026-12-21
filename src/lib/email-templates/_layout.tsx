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
 * Shared look for booking emails: soft grey canvas, white rounded card,
 * a header band in the business's brand colour, and table-based detail rows
 * (flexbox is ignored by Outlook and many webmail clients).
 */

const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

/** Pick black or white text so the header stays readable on any brand colour. */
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
  return lum > 0.4 ? "#111111" : "#ffffff";
}

export function safeColor(hex: string | undefined, fallback = "#111111"): string {
  return hex && /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex.trim())
    ? hex.trim().startsWith("#")
      ? hex.trim()
      : `#${hex.trim()}`
    : fallback;
}

export const EmailShell = ({
  preview,
  brandColor,
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  preview: string;
  brandColor: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) => {
  const fg = readableOn(brandColor);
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
            <Section style={{ ...styles.header, backgroundColor: brandColor }}>
              <Text style={{ ...styles.eyebrow, color: fg }}>{eyebrow}</Text>
              <Text style={{ ...styles.title, color: fg }}>{title}</Text>
              {subtitle && <Text style={{ ...styles.subtitle, color: fg }}>{subtitle}</Text>}
            </Section>
            <Section style={styles.content}>{children}</Section>
          </Section>
          <Section style={styles.footerWrap}>{footer}</Section>
        </Container>
      </Body>
    </Html>
  );
};

/** Label / value list, one table row per item, hairline between rows. */
export const DetailList = ({
  items,
}: {
  items: Array<[string, string | undefined | null | false]>;
}) => {
  const rows = items.filter((i): i is [string, string] => !!i[1]);
  return (
    <Section style={styles.details}>
      {rows.map(([label, value], idx) => (
        <Row key={label} style={idx < rows.length - 1 ? styles.detailRowDivider : undefined}>
          <Column style={styles.detailLabel}>{label}</Column>
          <Column style={styles.detailValue}>{value}</Column>
        </Row>
      ))}
    </Section>
  );
};

export const PrimaryButton = ({
  href,
  color,
  children,
}: {
  href: string;
  color: string;
  children: React.ReactNode;
}) => (
  <Section style={{ textAlign: "center", margin: "28px 0 0" }}>
    <Button
      href={href}
      style={{ ...styles.button, backgroundColor: color, color: readableOn(color) }}
    >
      {children}
    </Button>
  </Section>
);

export const SecondaryLink = ({
  href,
  color,
  children,
}: {
  href: string;
  color: string;
  children: React.ReactNode;
}) => (
  <Text style={{ textAlign: "center", margin: "14px 0 0", fontSize: "14px" }}>
    <Link href={href} style={{ color: linkColor(color), fontWeight: 600, textDecoration: "none" }}>
      {children}
    </Link>
  </Text>
);

/** Very light brand colours (e.g. pale yellow) would vanish as link text on white. */
function linkColor(color: string): string {
  return readableOn(color) === "#111111" ? "#111111" : color;
}

export const styles = {
  body: { backgroundColor: "#f3f4f6", fontFamily: FONT, margin: 0, padding: "32px 0" },
  outer: { maxWidth: "560px", width: "100%", padding: "0 12px" },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: "16px",
    overflow: "hidden",
    border: "1px solid #e5e7eb",
  },
  header: { padding: "32px 32px 28px" },
  eyebrow: {
    fontSize: "12px",
    letterSpacing: "0.08em",
    textTransform: "uppercase" as const,
    fontWeight: 600,
    margin: "0 0 10px",
    opacity: 0.85,
  },
  title: {
    fontSize: "26px",
    lineHeight: "32px",
    fontWeight: 700,
    margin: 0,
    letterSpacing: "-0.01em",
  },
  subtitle: { fontSize: "15px", lineHeight: "22px", margin: "8px 0 0", opacity: 0.9 },
  content: { padding: "28px 32px 32px" },
  text: { fontSize: "15px", lineHeight: "24px", color: "#374151", margin: "0 0 12px" },
  details: {
    backgroundColor: "#f9fafb",
    border: "1px solid #eef0f3",
    borderRadius: "12px",
    padding: "4px 20px",
    marginTop: "20px",
  },
  detailRowDivider: { borderBottom: "1px solid #eceef1" },
  detailLabel: {
    fontSize: "13px",
    color: "#6b7280",
    padding: "12px 12px 12px 0",
    width: "38%",
    verticalAlign: "top" as const,
  },
  detailValue: {
    fontSize: "14px",
    color: "#111827",
    fontWeight: 600,
    padding: "12px 0",
    textAlign: "right" as const,
    verticalAlign: "top" as const,
    wordBreak: "break-word" as const,
  },
  button: {
    fontSize: "15px",
    fontWeight: 600,
    borderRadius: "10px",
    padding: "14px 28px",
    textDecoration: "none",
    display: "inline-block",
  },
  qrBox: {
    textAlign: "center" as const,
    marginTop: "28px",
    padding: "24px 16px 20px",
    border: "1px dashed #d1d5db",
    borderRadius: "12px",
  },
  qrCaption: { fontSize: "13px", color: "#6b7280", margin: "0 0 14px" },
  code: {
    fontSize: "13px",
    color: "#111827",
    fontFamily: "'SFMono-Regular', Menlo, Consolas, monospace",
    letterSpacing: "0.06em",
    margin: "12px 0 0",
  },
  footerWrap: { padding: "20px 24px 0", textAlign: "center" as const },
  footer: { fontSize: "12px", lineHeight: "18px", color: "#9ca3af", margin: "0 0 4px" },
};

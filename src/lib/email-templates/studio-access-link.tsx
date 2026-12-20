import React from "react";
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  businessName?: string;
  link?: string;
  brandColor?: string;
}

const Email = ({ businessName = "your studio", link = "https://skedjual.com", brandColor = "#111111" }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your classes at {businessName}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={{ ...heading, color: brandColor }}>Your classes</Heading>
        <Text style={text}>Use the button below to see your upcoming classes and remaining sessions at <strong>{businessName}</strong>. You can also cancel or move a class from there.</Text>
        <Button href={link} style={{ ...button, backgroundColor: brandColor }}>View my classes</Button>
        <Text style={footer}>This link works for 24 hours. If you didn't ask for it, you can ignore this email.</Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (data: Record<string, any>) => `Your classes at ${data.businessName ?? "your studio"}`,
  displayName: "Studio: my classes link",
  previewData: { businessName: "Core Pilates", link: "https://skedjual.com/my-classes?t=example" },
} satisfies TemplateEntry;

const main = { backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif" };
const container = { maxWidth: "560px", padding: "32px 24px" };
const heading = { fontSize: "24px" };
const text = { color: "#222222", fontSize: "15px", lineHeight: "24px" };
const button = { color: "#ffffff", padding: "14px 20px", borderRadius: "8px", marginTop: "12px" };
const footer = { color: "#777777", fontSize: "12px", marginTop: "24px" };

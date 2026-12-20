import React from "react";
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  businessName?: string;
  fullName?: string;
  email?: string;
}

const Email = ({ businessName = "New business", fullName = "Not provided", email = "Not provided" }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{businessName} has requested access to Skedjual.</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={wordmark}>SKEDJUAL</Text>
        <Heading style={heading}>New access request</Heading>
        <Text style={text}>A new account is waiting for your approval.</Text>
        <Text style={text}><strong>Business:</strong> {businessName}</Text>
        <Text style={text}><strong>Name:</strong> {fullName}</Text>
        <Text style={text}><strong>Email:</strong> {email}</Text>
        <Button href="https://skedjual.com/admin" style={button}>Review account</Button>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: "New Skedjual access request",
  displayName: "New access request",
  previewData: { businessName: "The Studio", fullName: "Alex Morgan", email: "alex@example.com" },
} satisfies TemplateEntry;

const main = { backgroundColor: "#ffffff", fontFamily: "Arial, sans-serif" };
const container = { maxWidth: "560px", padding: "32px 24px" };
const wordmark = { color: "#111111", fontSize: "24px", fontWeight: 800 };
const heading = { color: "#111111", fontSize: "24px" };
const text = { color: "#222222", fontSize: "15px", lineHeight: "24px" };
const button = { backgroundColor: "#111111", color: "#ffffff", padding: "14px 20px", borderRadius: "6px", marginTop: "16px" };
import { DEMO_EMAIL, DEMO_SLUG, DEMO_USER_ID } from "./demo-mode";
import { ROLE_ACCESS } from "../team-access";

export type Row = Record<string, any>;
export type DemoDb = Record<string, Row[]>;

const uid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const hoursOf = (days: number[], open = "10:00", close = "19:00") =>
  Object.fromEntries(
    [0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), { enabled: days.includes(d), open, close }]),
  );

const hex = (n: number) => {
  let s = "";
  let x = n * 2654435761;
  while (s.length < 32) {
    x = (x * 1103515245 + 12345) % 2147483647;
    s += x.toString(16).padStart(8, "0");
  }
  return s.slice(0, 32);
};

/** Fictional sample business with a month of bookings around "now". Fully fabricated. */
export function createDemoDb(now = new Date()): DemoDb {
  const iso = (d: Date) => d.toISOString();
  const created = iso(new Date(now.getTime() - 60 * 86400000));

  const locZam = uid("10000000", 1);
  const locCai = uid("10000000", 2);
  const catHair = uid("20000000", 1);
  const catNails = uid("20000000", 2);
  const catSkin = uid("20000000", 3);
  const catBody = uid("20000000", 4);

  const employees: Row[] = [
    { id: uid("30000000", 1), name: "Nour Adel", email: "nour@example.com", image_url: null, has_own_schedule: false, working_hours: null, is_active: true },
    { id: uid("30000000", 2), name: "Salma Fouad", email: "salma@example.com", image_url: null, has_own_schedule: false, working_hours: null, is_active: true },
    { id: uid("30000000", 3), name: "Karim Wahba", email: "karim@example.com", image_url: null, has_own_schedule: true, working_hours: hoursOf([1, 3, 4], "12:00", "18:00"), is_active: true },
    { id: uid("30000000", 4), name: "Dina Sherif", email: "dina@example.com", image_url: null, has_own_schedule: false, working_hours: null, is_active: true },
  ].map((e) => ({ ...e, user_id: DEMO_USER_ID, created_at: created, updated_at: created }));

  const snap = (e: Row) => ({
    id: e.id, name: e.name, email: e.email, image_url: e.image_url,
    has_own_schedule: e.has_own_schedule, working_hours: e.has_own_schedule ? e.working_hours : null, is_active: e.is_active,
  });
  const [nour, salma, karim, dina] = employees;

  const svc = (n: number, o: Row): Row => ({
    id: uid("40000000", n), user_id: DEMO_USER_ID, description: null, has_duration: true, has_schedule: true, has_time: true,
    is_active: true, slot_interval_minutes: 30, slot_capacity: 1, locations: [], created_at: created, updated_at: created,
    working_hours: hoursOf([0, 1, 2, 3, 4, 6]), ...o,
  });
  const services: Row[] = [
    svc(1, { name: "Haircut & styling", category_id: catHair, location_id: locZam, price_cents: 50000, duration_minutes: 45, description: "Wash, cut and blow-dry.", staff_members: [snap(nour), snap(dina)] }),
    svc(2, { name: "Colour & highlights", category_id: catHair, location_id: locZam, price_cents: 140000, duration_minutes: 120, slot_interval_minutes: 60, staff_members: [snap(nour)] }),
    svc(3, { name: "Blow-dry", category_id: catHair, location_id: locZam, price_cents: 30000, duration_minutes: 30, slot_capacity: 2, staff_members: [snap(nour), snap(dina)] }),
    svc(4, { name: "Gel manicure", category_id: catNails, location_id: locZam, price_cents: 35000, duration_minutes: 45, slot_capacity: 2, staff_members: [snap(dina)] }),
    svc(5, { name: "Pedicure", category_id: catNails, location_id: locZam, price_cents: 40000, duration_minutes: 60, staff_members: [snap(dina)] }),
    svc(6, { name: "Signature facial", category_id: catSkin, location_id: locCai, price_cents: 85000, duration_minutes: 60, description: "Deep cleanse, exfoliation and hydration.", staff_members: [snap(salma)] }),
    svc(7, { name: "Skin consultation", category_id: catSkin, location_id: locCai, price_cents: 25000, duration_minutes: 30, staff_members: [snap(salma)] }),
    svc(8, { name: "Relaxing massage", category_id: catBody, location_id: locCai, price_cents: 90000, duration_minutes: 60, staff_members: [snap(karim)] }),
    svc(9, { name: "Hot stone massage", category_id: catBody, location_id: locCai, price_cents: 120000, duration_minutes: 90, slot_interval_minutes: 60, staff_members: [snap(karim)] }),
  ];

  const locations: Row[] = [
    { id: locZam, user_id: DEMO_USER_ID, name: "Zamalek", address: "12 Brazil St, Zamalek, Cairo", maps_url: "https://maps.google.com/?q=Zamalek+Cairo", created_at: created, updated_at: created },
    { id: locCai, user_id: DEMO_USER_ID, name: "New Cairo", address: "90th Street, Fifth Settlement, New Cairo", maps_url: "https://maps.google.com/?q=Fifth+Settlement+Cairo", created_at: new Date(Date.parse(created) + 1000).toISOString(), updated_at: created },
  ];

  const cat = (id: string, name: string, description: string | null, sort_order: number, location_ids: string[]): Row => ({
    id, user_id: DEMO_USER_ID, name, description, sort_order, location_ids, location_sort: Object.fromEntries(location_ids.map((l) => [l, sort_order])), created_at: created, updated_at: created,
  });
  const service_categories: Row[] = [
    cat(catHair, "Hair", "Cuts, colour and styling.", 0, [locZam]),
    cat(catNails, "Nails", null, 1, [locZam]),
    cat(catSkin, "Skin care", "Facials and consultations.", 2, [locCai]),
    cat(catBody, "Massage", "Relax and recover.", 3, [locCai]),
  ];

  const people = [
    ["Maya Hassan", "maya.hassan@example.com", "+20 100 555 0101"],
    ["Omar Ali", "omar.ali@example.com", "+20 100 555 0102"],
    ["Lina Samir", "lina.samir@example.com", "+20 100 555 0103"],
    ["Adam Nour", "adam.nour@example.com", "+20 100 555 0104"],
    ["Hana Mostafa", "hana.mostafa@example.com", "+20 100 555 0105"],
    ["Youssef Tarek", "youssef.tarek@example.com", "+20 100 555 0106"],
    ["Rana Khaled", "rana.khaled@example.com", "+20 100 555 0107"],
    ["Mariam Essam", "mariam.essam@example.com", "+20 100 555 0108"],
    ["Tamer Hosny", "tamer.hosny@example.com", "+20 100 555 0109"],
    ["Farida Magdy", "farida.magdy@example.com", "+20 100 555 0110"],
    ["Sara Ibrahim", "sara.ibrahim@example.com", "+20 100 555 0111"],
    ["Ziad Gamal", "ziad.gamal@example.com", "+20 100 555 0112"],
  ];
  const imported_clients: Row[] = people.map(([name, email, phone], i) => ({
    id: uid("50000000", i + 1), user_id: DEMO_USER_ID, name, email, phone, notes: null,
    client_code: `CL-${String(i + 1).padStart(7, "0")}`, client_seq: i + 1,
    name_key: name.toLowerCase(), phone_digits: phone.replace(/\D/g, ""),
    created_at: created, updated_at: created,
  }));

  // Deterministic pseudo-random bookings from 40 days ago to 10 days ahead.
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const bookings: Row[] = [];
  let n = 0;
  for (let off = -40; off <= 10; off++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
    if (day.getDay() === 5) continue; // closed Fridays
    const count = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < count; k++) {
      const s = services[Math.floor(rnd() * services.length)];
      const c = imported_clients[Math.floor(rnd() * imported_clients.length)];
      const staff = (s.staff_members as Row[])[0];
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10 + Math.floor(rnd() * 8), rnd() < 0.5 ? 0 : 30);
      if (off === 0 && start.getTime() < now.getTime() - 3600000 && rnd() < 0.3) continue;
      const past = start.getTime() < now.getTime();
      const r = rnd();
      const status = past ? (r < 0.78 ? "completed" : r < 0.9 ? "cancelled" : "confirmed") : (r < 0.6 ? "confirmed" : r < 0.9 ? "pending" : "cancelled");
      const loc = locations.find((l) => l.id === s.location_id)!;
      const createdAt = new Date(Math.min(now.getTime() - 3600000, start.getTime() - (1 + Math.floor(rnd() * 5)) * 86400000));
      n++;
      bookings.push({
        id: uid("60000000", n), user_id: DEMO_USER_ID, client_ref: c.id,
        customer_name: c.name, customer_email: c.email, customer_phone: c.phone,
        service_id: s.id, starts_at: iso(start), duration_minutes: s.duration_minutes, status,
        notes: rnd() < 0.12 ? "First visit" : null, image_url: null,
        booking_code: `BK-${hex(n).slice(0, 5).toUpperCase().replace(/[01OI]/g, "7")}`, confirmation_token: hex(n),
        reminder_sent_at: !past && status === "confirmed" && rnd() < 0.4 ? iso(new Date(now.getTime() - 3600000)) : null,
        reminder_confirmed_at: null, review_request_sent_at: null,
        staff_id: staff?.id ?? null, staff_name: staff?.name ?? null,
        location_id: loc.id, location_name: loc.name, location_address: loc.address,
        created_at: iso(createdAt), updated_at: iso(createdAt),
      });
    }
  }

  const profile: Row = {
    id: DEMO_USER_ID, email: DEMO_EMAIL, business_name: "Bloom Studio", full_name: "Demo Owner", logo_url: null,
    brand_color: "#6366f1", currency: "EGP", timezone: null, slug: DEMO_SLUG, working_hours: hoursOf([0, 1, 2, 3, 4, 6]),
    slot_interval_minutes: 30, slot_capacity: 1, show_booking_codes: true, email_branding_enabled: false,
    google_review_url: null, google_place_id: null, google_maps_url: null, location_address: null, review_request_enabled: false,
    approval_status: "approved", is_active: true, features: { multi_location_enabled: true }, booking_theme: "system", booking_template: "classic",
    reminder_hours_before: 12, created_at: created, updated_at: created,
  };

  return {
    profiles: [profile],
    subscriptions: [{
      id: uid("70000000", 1), user_id: DEMO_USER_ID, tier: "pro", status: "active", stripe_customer_id: null,
      stripe_subscription_id: null, current_period_end: iso(new Date(now.getTime() + 30 * 86400000)), created_at: created, updated_at: created,
    }],
    user_roles: [],
    team_members: [
      {
        id: uid("80000000", 1), owner_id: DEMO_USER_ID, member_id: uid("81000000", 1), email: nour.email, full_name: nour.name, employee_id: nour.id,
        ...ROLE_ACCESS.staff, location_ids: [], booking_emails_enabled: false, invite_pending: false, created_at: created, updated_at: created,
      },
      {
        id: uid("80000000", 2), owner_id: DEMO_USER_ID, member_id: uid("81000000", 2), email: "mona@example.com", full_name: "Mona Fathy", employee_id: null,
        ...ROLE_ACCESS.front_desk, location_ids: [locZam], booking_emails_enabled: true, invite_pending: true, created_at: created, updated_at: created,
      },
    ],
    locations, service_categories, services, employees, imported_clients, bookings,
  };
}

import { EMPTY_FOLLOW_UP_SUMMARY } from "../../lib/inquiryFollowUp/summary";
import { INQUIRY_SELECT } from "../../lib/adminInquiries";
import type { Page } from "@playwright/test";
import { DEFAULT_NAV_CONFIG } from "../../lib/navConfig";
import { invoiceRow, INVOICE_ID } from "../unit/portalDocuments/fixtures";
import { invoiceStanding } from "../../lib/invoices/status";
import { checkInvoice } from "../../lib/invoices/validate";
import { formFromRecord } from "../../app/admin/invoices/editorState";
import type { InvoiceRecord } from "../../lib/invoices/types";
import { contractRow, SETTINGS, CONTRACT_ID } from "../unit/contracts/fixtures";
import { contractDetail } from "../../lib/contracts/adminView";

export { INVOICE_ID, CONTRACT_ID };
const today = "2027-03-10";
const record: InvoiceRecord = {
  invoice: invoiceRow({ status: "draft", sent_at: null }), payments: [],
  items: [{ id: "item", invoice_id: INVOICE_ID, position: 0, kind: "package", catalog_key: "", name: "Graduation Session", description: "Portrait photography", quantity: 1, unit_cents: 42500 }],
  schedule: [],
};
const invoice = { id: INVOICE_ID, number: 2001, status: "draft", practice: false, clientName: "Ana Synthetic", clientEmail: "ana@example.com", serviceLabel: "Graduation Session", sessionDate: "2027-05-16", issueDate: today, dueDate: "2027-05-16", totalCents: 42500, paidCents: 0, outstandingCents: 42500, overdueCents: 0, inquiryId: null, unpaid: false, blocked: false, scheduleProblem: false, pendingReports: 0, sentAt: null, lastViewedAt: null, createdAt: today };
const contract = contractDetail({contract:contractRow({inquiry_id:501}),signatures:[]}, SETTINGS, today, null);
const empty = {data:[],sessions:[],payments:[],items:[],warnings:[],rules:[],entries:[],inquiries:[],photos:[],images:[],total:0,posts:[],testimonials:[],sources:[],folders:[],rows:[],drafts:[],galleries:[],recent:[]};
const inquiry = {...Object.fromEntries(INQUIRY_SELECT.split(",").map(key=>[key,null])),id:501,name:"Ana Synthetic",email:"ana@example.com",message:"Portrait session inquiry",status:"new",session_type:"graduation",created_at:"2026-12-10T12:00:00Z"};
const fixtures: Record<string, unknown> = {
  "/api/admin/inquiries": {inquiries:[inquiry],inquiry},
  "/api/admin/inquiries/501/resources": {invoices:[],contracts:[],galleries:[]},
  "/api/admin/chat/conversations": [],
  "/api/admin/location-library": {locations:[],places:[],sessions:[]},
  "/api/admin/page-photos": {errors:[],pages:[],schoolSources:{},unmatchedGrads:[],heldBack:[],sessionsNeedingFacts:[]},
  "/api/admin/inquiry-follow-ups": EMPTY_FOLLOW_UP_SUMMARY,
  "/api/admin/inbox-assistant": {
    mode: "off", canPreview: false, canLive: false, health: "Paused", pending: 0,
    lastSync: null, watchExpires: null, spend: 0, budget: 5, warning: 4, items: [],
  },
  "/api/admin/login": { ok: true },
  "/api/admin/invoices": { invoices: [invoice], metrics: { outstandingCents: 42500, overdueCents: 0, receivedThisMonthCents: 0, awaitingPayment: 0, overdue: 0, drafts: 1 }, settingsProblems: [], today },
  [`/api/admin/invoices/${INVOICE_ID}`]: {record,standing:invoiceStanding(record.invoice,record.schedule,record.payments,today),check:checkInvoice(formFromRecord(record),today),linkPath:null,bookingPath:null,events:[],emails:[],unattached:[],reports:[],settingsProblems:[],remindersEnabled:false,today},
  "/api/admin/invoices/bookings": {bookings:[]},
  "/api/admin/contracts": {contracts:[contract.summary],metrics:{drafts:1,awaiting:0,needsCountersignature:0,signed:0},today},
  [`/api/admin/contracts/${CONTRACT_ID}`]: {...contract,events:[],emails:[],linkPath:"",remindersEnabled:false,photographerName:"Synthetic Photographer",today},
  "/api/admin/contract-settings": { settings: SETTINGS },
  "/api/admin/contract-templates": { templates: [], fields: [] },
  "/api/admin/invoice-settings": { settings: { business_name: "Synthetic Studio", contact_email: "", contact_phone: "", banner_image_url: "",
    accepted_methods: [], recipient_name: "", zelle_recipient: "", zelle_qr_url: "", venmo_username: "", venmo_link: "", venmo_qr_url: "",
    payment_instructions: "", reference_instructions: "", default_tax_rate_bps: 0, retainer_due_days: 0, reminders_enabled: false }, problems: [] },
  "/api/admin/practice": { clientName: "Practice client", inbox: "practice@example.test", invoices: [], contracts: [] },
  "/api/admin/nav-config": {config:DEFAULT_NAV_CONFIG},
  "/api/admin/users": {users:[{id:"fixture",email:"client@example.test",provider:"email",created_at:"2026-12-10T12:00:00Z",confirmed_at:null}]},
  "/api/vault": {folders:[{name:"Fixture",notes:[{id:"fixture",folder:"Fixture",title:"Sample note",content:"# Readable heading\nSample body copy\n- Note item"}]}]},
  "/api/ai/rules": { permanent:{hardRules:["Sample rule"],styleNotes:[],bannedPhrases:[],source:"Fixture"},learned:{pending:[],approved:[],rejected:[],superseded:[]},activeInPrompt:[] },
  "/api/ai/usage": {summary:{month:"2026-12",estimatedSpendUsd:0,unknownModels:[],draftsGenerated:0,regenerations:0,failures:0,avgCostPerDraftUsd:0,avgInputTokens:0,avgOutputTokens:0,avgDurationMs:0,cacheHitRate:0,topModel:null},budget:{spentUsd:0,budgetUsd:10,percentUsed:0,state:"ok",message:null},config:{model:"fixture",effort:"medium",unpricedModel:false,monthlyBudgetUsd:10,enforceLimit:false},disclaimer:"Fixture usage"},
  "/api/admin/galleries/options": {clients:[],categories:[]},
  "/api/admin/attention": {...empty,checkedAt:"2026-12-10T12:00:00Z"},
};

/** Intercept every API and Supabase request: this suite never reads or writes real records. */
export async function mockAdmin(page: Page) {
  await page.route("**/api/**", route => route.fulfill({json:fixtures[new URL(route.request().url()).pathname] ?? empty}));
  await page.route("http://127.0.0.1:55320/**", route => route.fulfill({json:[]}));
  await page.route("**/*.supabase.co/**", route => route.fulfill({json:[]}));
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.emulateMedia({reducedMotion:"reduce"});
}

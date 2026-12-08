// Vendor Messages inbox. The conversations list + thread view are identical to
// the admin Queries screen, and the backend scopes /chat/conversations to the
// caller (a vendor sees only their own order + support threads). So we reuse the
// exact same screen here rather than duplicate the chat UI — reached from the
// top-bar chat icon (/vendor/messages).
export { default } from "@/app/[locale]/admin/support/page";

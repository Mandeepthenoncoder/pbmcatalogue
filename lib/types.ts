export type Role = "cataloger" | "approver" | "admin";
export type Lang = "en" | "hi" | "te";
export type Water = "fresh" | "salt";
export type Kind = "piece" | "shelf" | "colour" | "shape" | "pearl";

export type Me = { user_id: string; name: string; role: Role; language: Lang; active: boolean; login: string };
export type Vendor = { id: number; code: string; name: string; active: boolean };
export type Option = {
  id: number; kind: Kind; label_en: string; label_hi: string | null; label_te: string | null;
  icon: string | null; hex: string | null; prefix: string | null; sort: number; active: boolean;
};
export type Item = {
  id: number; code: string; design_id: number; shelf_id: number; number: number; piece_id: number; name: string;
  water: Water; pearl_id: number | null; colour_id: number; shape_id: number; size_mm: number;
  price: number | null; live: boolean; stock: number; photo_id: string | null; vendors: string[]; created_at: string;
};
export type Match = { type_id: number; design_id: number; photo_id: string; likeness: number; item: Item };
export type Bag = { id: number; vendor_id: number; water: Water; opened_at: string };
export type Entry = {
  id: number; bag_id: number; type_id: number | null; photo_id: string; qty: number;
  kind: "same" | "new_type" | "new_design"; status: "waiting" | "approved" | "rejected"; created_at: string; created_by: string;
};
/** Facts that make a type: what the cataloger confirms and the approver can fix. */
export type Facts = { piece: number | null; shelf: number | null; pearl: number | null; colour: number | null; shape: number | null; size: number | null };

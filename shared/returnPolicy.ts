/**
 * Peza returns and refunds policy: the single source for the /returns page.
 *
 * Reviewed and approved by the owner's lawyer (owner confirmation, 2026-12-07).
 * Any change to this text needs legal sign-off again: update RETURN_POLICY_UPDATED
 * and record it in docs/RETURN_POLICY.md. Do not add promises operations cannot keep.
 */
import { SHIPPING_FEE_K } from "./payments.js";

export const RETURN_POLICY_UPDATED = "2026-12-07";
export const CHANGE_OF_MIND_DAYS = 7;
export const FAULTY_REPORT_DAYS = 30;
export const REFUND_DAYS = 7;
export const SUPPORT_WHATSAPP = "260570230160";
export const SUPPORT_WHATSAPP_DISPLAY = "+260 57 023 0160";
export const CCPC_TOLL_FREE = "5678";
export const COMPANY_NAME = "Kivara Technologies";
export const COMPANY_PHONE = "260573322357";
export const COMPANY_PHONE_DISPLAY = "+260 57 332 2357";

export interface PolicySection { id: string; heading: string; paragraphs?: string[]; bullets?: string[] }

export const RETURN_POLICY_SUMMARY = [
  "Check your order when it arrives. If it is wrong or damaged, refuse it and pay nothing.",
  `Changed your mind? Ask to return most items within ${CHANGE_OF_MIND_DAYS} days of delivery.`,
  "Faulty or not as described? We replace it or refund you, and we pay the return delivery.",
  `Refunds are paid within ${REFUND_DAYS} days of the item reaching us.`,
];

export const RETURN_POLICY: PolicySection[] = [
  {
    id: "about",
    heading: "1. About this policy",
    paragraphs: [
      `This policy explains how to return something you bought on Peza (shop.peza.africa or through Peza on WhatsApp) and how refunds work. Peza is run by ${COMPANY_NAME} ("we", "us"). Peza is a marketplace: many products are sold by independent sellers. Whoever sold the item, you deal with Peza and we handle the return with the seller for you.`,
      "Nothing in this policy takes away your rights under Zambian law, including the Competition and Consumer Protection Act, 2010 and the Electronic Communications and Transactions Act, 2021. If this policy and the law differ, the law applies.",
    ],
  },
  {
    id: "on-delivery",
    heading: "2. Check your order when it arrives",
    paragraphs: ["You pay cash on delivery, after you have seen your goods. Before you pay, check that:"],
    bullets: [
      "it is the item, size, colour and quantity you ordered;",
      "it is not damaged, opened or missing parts;",
      "the price matches your order.",
    ],
  },
  {
    id: "on-delivery-refuse",
    heading: "If something is wrong at delivery",
    paragraphs: [
      "You can refuse the item and pay nothing for it, including delivery. Tell the rider the reason. We will contact you to arrange the right item or cancel the order.",
    ],
  },
  {
    id: "change-of-mind",
    heading: "3. Changed your mind",
    paragraphs: [
      `You can ask to return an item within ${CHANGE_OF_MIND_DAYS} days of delivery without giving a reason. The item must be unused, with its tags, and in its original packaging with everything that came with it.`,
      `We refund the price you paid for the item. The original delivery fee (K${SHIPPING_FEE_K} for deliveries within Zambia) and the cost of returning the item are not refunded when you return an item because you changed your mind, unless the law says otherwise.`,
    ],
  },
  {
    id: "exceptions",
    heading: "Items you cannot return because you changed your mind",
    paragraphs: ["For health, safety or practical reasons, these items cannot be returned for a change of mind. They are still covered if they are faulty or not as described (section 4):"],
    bullets: [
      "food, fresh produce, live animals and plants, and other goods that spoil or expire quickly;",
      "cosmetics, beauty and personal-care products, and underwear, once the seal or packaging is opened;",
      "items made, altered or personalised to your order, such as tailored clothing;",
      "music, films, games and software once the seal is broken, or once downloaded or activated;",
      "SIM cards, airtime, vouchers and gift cards.",
    ],
  },
  {
    id: "faulty",
    heading: "4. Faulty, damaged or not as described",
    paragraphs: [
      "Items you buy must work properly, be fit for their normal purpose and match their description. If an item is faulty, damaged, unsafe, not what was described, or not fit for a purpose you told us about before you bought it, you can choose:",
    ],
    bullets: [
      "a replacement, where one is available; or",
      "a full refund of the price you paid, including the delivery fee.",
    ],
  },
  {
    id: "faulty-more",
    heading: "How faulty items are handled",
    paragraphs: [
      `Please tell us as soon as you notice the problem. We will accept a report within ${FAULTY_REPORT_DAYS} days of delivery for any fault, and after that for faults that were present when the item was delivered, as the law allows. Where a product has a manufacturer's or seller's warranty, we will also help you claim under it.`,
      "We collect the item or pay the cost of returning it. A fault caused by misuse, accident, normal wear and tear, or not following the instructions is not covered.",
    ],
  },
  {
    id: "how",
    heading: "5. How to return an item",
    bullets: [
      `Message us on WhatsApp at ${SUPPORT_WHATSAPP_DISPLAY} with your order number, the item, the reason, and a photo if it is faulty or damaged.`,
      "We reply with how the return will work. Usually a rider collects it, or you drop it at an agreed point. Please do not send items back without speaking to us first.",
      "Pack the item safely with everything that came with it. Keep the delivery receipt or order message until your return is complete.",
      "We check the item when it reaches us and tell you the result.",
    ],
  },
  {
    id: "refunds",
    heading: "6. Refunds",
    paragraphs: [
      `Once we have received and checked the returned item, we pay your refund within ${REFUND_DAYS} days. Because you paid cash on delivery, we refund to your Airtel Money or MTN MoMo number, or another method we agree with you. We may ask you to confirm that the number is in your name.`,
      "If the returned item is used, damaged or missing parts and the problem is not a fault, we may return it to you or refund a reduced amount that reflects its condition. We will tell you before we decide.",
    ],
  },
  {
    id: "cancel",
    heading: "7. Cancelling an order",
    paragraphs: [
      "You can cancel an order for free at any time before it is dispatched. Message us on WhatsApp with your order number. After dispatch, you can refuse the item at delivery (section 2) or return it under this policy.",
    ],
  },
  {
    id: "sellers",
    heading: "8. Items sold by other sellers",
    paragraphs: [
      "Sellers on Peza must follow this policy. Peza is your contact for every return, and we work with the seller to put things right. A seller cannot refuse a return that this policy or the law allows.",
    ],
  },
  {
    id: "help",
    heading: "9. Questions and complaints",
    paragraphs: [
      `Contact us on WhatsApp at ${SUPPORT_WHATSAPP_DISPLAY}, or call ${COMPANY_NAME} on ${COMPANY_PHONE_DISPLAY}. We aim to reply within one working day.`,
      `If you are not happy with how we handled your return, you can contact the Competition and Consumer Protection Commission (CCPC) on its toll-free line ${CCPC_TOLL_FREE}.`,
    ],
  },
];

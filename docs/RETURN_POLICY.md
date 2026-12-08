# Returns and refunds policy: legal basis and history

The policy text is in `shared/returnPolicy.ts` and is shown at `/returns`.

**Status: approved and live.** The draft was written by an AI assistant from public sources. On 2026-12-07 the owner confirmed that their lawyer reviewed and approved it, and asked for it to be published. Any later change to the text needs legal sign-off again: update `RETURN_POLICY_UPDATED` in `shared/returnPolicy.ts` and add a line to the change log below.

## Change log

| Date | Change | Approved by |
|---|---|---|
| 2026-12-07 | First version published | Owner, after lawyer review |
| 2026-12-07 | Names the operator, Kivara Technologies, and adds its phone number +260 57 332 2357 (sections 1 and 9) | Owner |

## 1. Law it is based on (reviewed by the owner's lawyer)

| Source | What the draft relies on | Confidence |
|---|---|---|
| Competition and Consumer Protection Act No. 24 of 2010, s.49, as amended by Act No. 21 of 2023 | Goods that are defective or unfit for purpose must be refunded within 7 days or an agreed reasonable time, or replaced if the consumer chooses. Policy §4. | Taken from search summaries of the official text. The official ZambiaLII page could not be opened (bot check). |
| Electronic Communications and Transactions Act No. 4 of 2021, s.66 | 7-day right to cancel without reason or penalty, with exclusions: personalised goods, goods that spoil quickly, unsealed audio/video/software. Policy §3. | Same. The exact start of the 7 days (agreement or delivery), who pays return costs, and the refund deadline are **not verified**. The draft counts from delivery, which favours the customer. |
| Same Act, s.67 | Customers must be able to review and correct an order before placing it. If not, they may cancel within 14 days. | Same. Worth checking the WhatsApp ordering flow against it. |
| CCPC | Toll-free line 5678 (from a CCPC consumer guide). Policy §9. | Check it is still current. |

Questions for the advocate:
1. Under s.66, can the customer be charged return delivery for a change-of-mind return, and can the original delivery fee be kept? The draft keeps both.
2. Are the excluded categories in §3 (opened cosmetics, underwear, SIM cards and airtime, vouchers) allowed under s.66? The draft wording is "unless the law says otherwise".
3. Is 30 days a fair window for reporting faults under s.49 ("reasonable time"), given the wording that keeps statutory rights?
4. Liability between Peza and third-party sellers. §8 makes Peza the single contact. Seller terms must oblige sellers to accept returns and refund Peza.
5. The policy should name the legal entity. Done: it names Kivara Technologies and its phone number. Still missing: the PACRA registration number and a physical address.

## 2. Business decisions the owner must confirm

| Decision | Draft default |
|---|---|
| Change-of-mind window | 7 days from delivery |
| Who pays return delivery (change of mind) | Customer. The delivery fee is not refunded. |
| Faulty items | Replacement or full refund including delivery. Peza collects or pays the return. |
| Fault report window | 30 days, plus longer where the law allows |
| Refund method and time | Airtel Money or MTN MoMo within 7 days of receiving the item. Needs someone with access to pay out, since only cash on delivery is enabled. |
| Partial refunds for used or damaged returns | Allowed, after telling the customer |
| Support channel | WhatsApp +260 57 023 0160 (the existing shop number, used only as a link) |
| Reply time | "Aim to reply within one working day" |

## 3. Also in the PR

- `/returns` page, sitemap entry, `llms.txt` link, and the full policy text in the server-rendered body.
- A link from the product page under the trust badges.
- Added after approval (2026-12-07): `hasMerchantReturnPolicy` structured data on every product page (7-day window, customer pays change-of-mind returns, faulty items free, link to `/returns`) and a "7-day returns" trust badge. Both read `CHANGE_OF_MIND_DAYS`, so they follow the policy text.

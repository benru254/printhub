# What to do next

Written 1 January 2027. In this order: each step makes the next one safer.

## Where we are

| Part | State |
|---|---|
| Print tools: cards, stickers, numbered books, booklets, glued books, banners | Built |
| Shop: products, prices, orders, proofs, payments, customers | Built |
| Step 1: your own price rules | Built, **waiting for your test** |
| Step 2: customer side (front and back, names, areas, same day, PIN) | Built, **waiting for your test** |
| Step 3: staff roles and the job moving from person to person | Next to build |
| Step 4: reprint from the saved final design | After that |
| Hosting on the internet | After that |

## Now: you

1. **Print one real order.** One file with several names, printed on SRA3, and cut. Check that every back is behind its own front (step 45 in [LOCAL-TEST.md](../LOCAL-TEST.md)). This is the most important test, because only your printer can answer it.
2. **Do the rest of the test list**, parts H and I. Write down the step number and what you saw.
3. **Put in your real prices.** Yours already: printing on 300 gsm, lamination, cutting, round corners. All other prices are examples: other papers, banners, offset, design, delivery areas, same day.
4. **Make the repository private.** GitHub → the repository → Settings → General → bottom of the page → Change visibility. Today anyone can copy the software you want to sell.
5. **Use it for one real week beside your normal way.** Put 10 to 20 real orders in with "New order for a customer". Every time you think "this is slow" or "where is…", write it down. That list is worth more than any new feature.

## Then: Claude builds

6. **Merge.** When you say steps 1 and 2 work, all waiting parts go into the main version.
7. **Step 3, roles.** Admin, manager, designer, operator, delivery. Each sees their own jobs. Designers and operators don't see prices. One person can hold several roles.
8. **Automatic daily backup.** Today you copy the folders by hand, and one day it will be forgotten.
9. **Step 4, reprint** from the final approved design, with the artwork locked.

## Before real customers: hosting

Now PrintHub only works on your Wi-Fi, while your computer is on. Hosting makes it open for everyone, day and night. It also switches on what needs a safe address (https): "Use my location", installing it on the home screen, and links that open anywhere.

| You need | About (check on the day) |
|---|---|
| A small server: 2 processors, 4 GB memory | From about €6 a month at Hetzner (not always available); others often cost more |
| A name, like `yourshop.co.ke` | About KSh 1,500 a year |
| https (the lock in the browser) | Free |

Do not host before steps 3 and 8 are done and your test week went well.

## Later: ideas that bring money

- **M-Pesa confirms itself.** The payment shows as paid without you checking. Needs a Safaricom Daraja account for your Till or Paybill.
- **WhatsApp messages by themselves** ("your order is ready"). Today you tap to send them. Meta charges per message.
- **Selling to other shops.** PrintHub is made for ONE shop per installation. My advice: give each new shop its own installation first. Their data stays apart and nothing has to be rebuilt. Look at "one website for all shops" after about 5 paying shops. First prove it in your own shop: your own numbers are the best sales talk.

## Please don't

- Build new features before the real print test.
- Let real customers in while the backup is still done by hand.
- Change the code yourself to fix something. Tell Claude what you saw: a fix in the wrong place comes back.

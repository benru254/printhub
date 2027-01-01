# Run PrintHub on your computer and your phone

This is the test run before hosting. Everything stays on your computer: nothing is on the
internet, and no customer can reach it.

## 1. Start it (Windows)

First time on this computer? Follow [README.md](README.md), part 1.

You need Node.js 22.13 or newer (https://nodejs.org, the LTS button). You do **not** need
PostgreSQL: with no `server/.env` file PrintHub keeps its orders in its own built-in
database, in the folder `server/data`.

1. Get the newest code (`git pull`, or ask Copilot to pull the branch).
2. In the `printhub` folder, double-click **`start-printhub.bat`**
   (or in PowerShell: `.\start-printhub.bat`).
3. Wait for:

   ```
   PrintHub is running.
     On this computer:         http://localhost:5181
     On a phone (same Wi-Fi):  http://192.168.x.x:5181
   ```

4. Leave that window open. Closing it stops PrintHub. To stop it: Ctrl+C.

The first start takes a few minutes. Run the same file again after every `git pull`.

If you made a `server/.env` file earlier with a `DATABASE_URL=postgres://...` line and
PostgreSQL is not installed, the start stops with "Cannot connect to PostgreSQL".
Delete that line (or the whole `server/.env` file) and start again.

## 2. Open it on your phone

1. Put the phone on the **same Wi-Fi** as the computer.
2. In the phone's browser type the "On a phone" address from the window, exactly
   (it starts with `http://`, not `https://`).
3. If it does not open: Windows Firewall is blocking it. When Windows asks about
   "Node.js", tick **Private networks** and Allow. If it never asked: Start menu →
   "Allow an app through Windows Firewall" → find Node.js → tick Private.

The same address is shown inside the app under Staff → Shop & prices → "Open PrintHub on a phone".

Things that only work after hosting (they need https): installing the app to the home
screen, working offline, and tracking links that open for customers outside your Wi-Fi.

## 3. First-time setup (5 minutes, on the computer)

1. Open `http://localhost:5181/#/staff`. Type the **setup code**, your name, a username and a
   password. The setup code is 8 numbers shown in the black PrintHub window (look for
   "SETUP CODE"). It stops a stranger from making themselves the owner. You need it once.
2. **Shop & prices** → fill in the shop name, WhatsApp number, where customers collect,
   and **How customers pay** (your Till / Paybill / Pochi number and the deposit %). Save.
3. Still in Shop & prices: the price list holds EXAMPLE prices. Put in yours and save.
   Switch "We take offset jobs" off if you never do offset.
4. **Products** → switch off what you do not sell. Open a product to change its sizes and
   quantities. If the worked-out price is not what you charge, use "Pin a price"
   (for example 100 = 500, 500 = 1,500, 1,000 = 2,500).
5. Printer button (top right, in Pro) → set your printer's real margins and sheets. Then
   Shop & prices → "Publish this computer's printers to customers".

## 4. Test checklist

Use the phone as the customer and the computer as the shop.

**A. A customer orders (phone)**

1. Open the phone address. You see "What do you want to print?" with products and prices.
2. Tap Business cards. Tap 500: the price at the bottom changes. Choose Matt lamination: it changes again.
3. Under "Your design" choose a PDF or two photos. You see a small picture and a green line saying if the size is right.
4. Type a name and a phone number. Tap **Send order**. You get an order code, what happens next, and how to pay (your Till number).
5. Tap **Track my order**.

**B. The shop works on it (computer, `#/staff`)**

6. The order is on the **Board** under "To check", soonest-needed first. Tap **Start checking**, then **Open: fix, send proof**.
7. Tap **Open in Cards, labels & stickers**. The customer's size and quantity are already set. Tap **Save print-ready PDF to order**, then **Send a proof to ... to approve**.
8. Back on the order, try the status **Printing**: PrintHub stops you, because the customer has not approved. Tap "No, wait for the customer".

**C. Proof and payment (phone)**

9. The tracking page now shows **Check your proof** with the picture. Tap **Something needs to change**, type a change, send.
10. On the computer the order shows the change in a box. Send a new proof (the green "Send a new proof" button takes any picture or PDF).
11. On the phone tap **Approve — print it**.
12. Tap **I have paid** and paste an M-Pesa message, for example:
    `UKB7XY12QP Confirmed. Ksh250.00 sent to MY SHOP on 16/11/26 at 10:02 AM.`
    It reads the code and the amount.

**D. Money and hand-over (computer)**

13. The order shows "says they paid — check". Tap **It came in**. Paid goes up, and the same code can never be used again.
14. Board: **Start printing**, then **Done — ready**, then **Collected**. Because a balance is left, PrintHub asks: record the payment, or hand over and the customer owes.
15. **Customers** shows what each customer has paid and owes. "Time to restock" lists regulars who have gone quiet, with a WhatsApp message ready.
16. On an order: **Print job ticket** and **Print invoice / receipt**.

**E. Buying again (phone)**

17. Go back to the first screen. Your order and an **Order again** card are at the top. Tap it, choose a quantity, tap Order: a new order with the same design, at today's price.
18. Tap **My orders**: every order, with what needs you.

**F. The other kinds of order**

19. Banners → Other size → type 1.5 × 4 metres → "I'll send it later" → Send. On the tracking page, send the design. In the shop, open it in **Banners, posters & large prints**: hem, eyelets, and parts when it is wider than the roll.
20. Flyers → 5,000: the price drops and says it is printed on the offset press (if offset is on).
21. Receipt & invoice books: choose duplicate, 50 per book, numbers start at 1. Order again later: the numbers carry on.
22. On the computer tap **+ New order for a customer**: the same screens, for a walk-in or WhatsApp customer. Typing part of a phone number finds customers you already have.
23. Business cards → "Design it for me": the design fee is added and no file is needed.

**G. New in Part 11**

24. Business cards: under Options you see **Edge of the design**. "Thin white border" is cheaper because more fit on an A3. Choose each one: the price changes.
25. Posters → A3 → Colour to the edge: it is printed on SRA3 with spare colour around it, then cut to exactly A3. Order one and open it from the shop to see the sheet.
26. Business cards → Other → type 990: it never costs more than 1,000.
27. On a **second phone** (or a private window) order with the SAME phone number but another name. Tap **My orders** there: only the new order shows, nothing from the first phone. In the shop, that order says which name the number is saved under.
28. In the shop, open an order and change its price under Money. On the customer's phone tap **Order again**: your agreed price is used, and the screen says so. Switch off "Use this price again when they reorder" to stop that.
29. Record a payment on an order, then set it to Cancelled: it says **Give back**. The board, the customer list and the order all show the same amount. Record the refund: it goes to 0.
30. Forgot-password test: stop PrintHub, then in the `server` folder run `npm run reset-password`. It lists the usernames. Then run `npm run reset-password -- YOURNAME`: it prints a new password.

**H. New in Part 12: your own price rules**

Do this first: if you changed the printer before, open the printer button (top right, in Pro) → Edit, tick **SRA3** and make it the usual sheet. Then Shop & prices → "Publish this computer's printers to customers".

31. Business cards, 85 × 55, 100, both sides: **KSh 380** (4 sheets × 70 + 100 for cutting). Matt: 540. Matt and rounded corners: 640.
32. Other → type 20: still 380, and it says 100 is the smallest order.
33. One side + Matt: you can choose "Printed side only" or "Both sides". With both sides printed there is no choice.
34. "See more sizes" shows the other sizes. "My own size" takes mm, cm or inches.
35. Choose a file with one page: it switches to One side by itself. Two pages: Both sides. A 90 × 55 file switches the size to 90 × 55.
36. Choose a design with ONE colour at its edge: 25 fit. Choose one with a stripe or photo at the edge: fewer fit, the price goes up, and it says why.
37. "More than one name or design?": put 200, 100, 100. Cutting becomes 3 × 100.
38. Shop & prices: change a price and look at **Test a price before you save** at the bottom. Nothing changes for customers until you tap Save prices.
39. Add your own service, for example Creasing, KSh 50 for every 100 pieces, only for Business cards. Save, then look at Business cards as a customer.
40. Add a lamination (for example Soft touch, 45). Then Products → Business cards → tick it under Lamination, save, and look as a customer.
41. Products → Business cards: change the smallest quantity, move a size up with ↑, add a size.

**I. New in Part 13: the customer side**

If you already saved your own prices, your old express and delivery fee are carried over. In Shop & prices look at **Faster than normal**, **Delivery** and **Opening hours** first: add "Same day" and your real areas there.

42. Phone, Business cards, choose a PDF with 2 pages: you see the front and the back as they will be cut. Tap **See it on the print sheet**: front side and back side.
43. A PDF with several names and ONE back (the back can be the first or the last page): it says which page is the back. Tap "Not right?" to choose another way, or another page as the back.
44. A PDF with front, back, front, back: every name keeps its own back. Change the quantity of each name, or leave one out with ✕: the price follows.
45. Send that order. In the shop open it in the cards tool: all names are laid out. **Save print-ready PDF**, and print it ONCE: every sheet you need is in it. Check on real paper that each back is behind its own front.
46. Send the proof: it shows every name with its quantity, and the back.
47. Under "When and where": before 11:00 on a working day "Same day" can be chosen, with its price. After 11:00 it is grey and says why.
48. "Deliver to me": choose an area, the price is added. Choose "Another place": the order goes to the shop with **Tell the delivery price** on it. Set it under Money.
49. In Google Maps: your place → Share → Copy. Paste it in the order. In the shop, "Open in Google Maps" opens that spot. ("Use my location" only appears after hosting: phones allow it only on a secure https address.)
50. After sending, choose a PIN. On another phone: My orders → phone number and PIN. All orders are there with a picture.
51. Forgotten PIN: in the shop, Customers → the customer → **They forgot the PIN**. Type the code on the phone under "I forgot my PIN".
52. Tap the blue "ⓘ" questions (What size should I take? Do I need lamination?): tell Claude which answers should be different.

If anything fails, tell Claude the step number and what you saw.

## 5. Where your data is

- Orders, customers, payments: the folder `server/data`.
- Customer files: the folder `server/uploads`.

To back up: stop PrintHub, copy both folders somewhere safe. To start again from nothing
(after testing): stop PrintHub and delete both folders.

When you host PrintHub for real customers, use a PostgreSQL database (set `DATABASE_URL`
in `server/.env`) with automatic backups. The built-in database is for testing and for a
single computer.

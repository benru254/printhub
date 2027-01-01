# How PrintHub works

A light lesson. You do not need to be a programmer.

## 1. The big picture

PrintHub is like your shop. Every part has one job.

```mermaid
flowchart LR
  P[Customer's phone] -->|order + design| S[Server]
  C[Shop's computer] -->|check, print, payment| S
  S --> D[(Database)]
  S --> F[Design files]
  P -. uses .- E[Engine]
  C -. uses .- E
  S -. uses .- E
```

| Part | In your shop it is | What it does |
|---|---|---|
| **Frontend** (the screens) | The counter | Everything people see and tap. Runs in the browser |
| **Server** | The manager | Receives orders, checks who you are, works out the price, decides what is allowed |
| **Database** | The record book | Orders, customers, payments, prices |
| **Files folder** | The shelf with designs | The PDFs and photos customers send |
| **Engine** | The experienced operator | All the maths: how many fit, where each one goes, the price, the PDF for the printer |

The black window **is** the server. Close it and the manager goes home: the screens can still open, but nobody takes the order.

## 2. Follow one order

Mary wants 100 business cards, 85 × 55 mm, both sides.

1. **She chooses.** Her phone shows products and prices that came from the server.
2. **She adds a PDF.** Her phone opens it. Two pages: a front and a back. She sees both.
3. **The engine works it out.** 25 cards fit on one SRA3 sheet, so 100 cards = 4 sheets.
4. **The price:** 4 sheets × KSh 70 + KSh 100 cutting = **KSh 380**.
5. **She taps Send.** The phone sends *what she chose*, not the price. The server works out the price again. So nobody can change their phone and order for KSh 1.
6. **The shop sees it** on the board. You check the design and send a proof.
7. **She approves and pays the deposit.** She types her M-Pesa code. It is only a message until you check your phone and tap **It came in**.
8. **You print.** The cards tool makes one PDF with the cards laid out on the sheet. The back is turned so each back falls behind its own front.
9. **Ready, then collected.** If she still owes, PrintHub asks you first.
10. **Order again.** The design and choices are saved. Next time is one tap.

The steps an order goes through:

`New → Checking → Proof sent → Approved → Printing → Ready → Collected`

(or *Needs customer* when something is missing, or *Cancelled*)

## 3. Three ideas that protect you

**One calculator.** The phone, the shop's computer and the server all use the same engine. So the price the customer sees is the price you charge, and the sheet they see is the sheet you print.

**Money is never rubbed out.** Payments work like a book written in pen. A mistake is corrected with a new line (a refund), never by erasing. What a customer owes is always added up from those lines, so it can't be quietly changed.

**Everyone sees only their part.** A customer opens their orders with a phone number and a PIN. Staff have a username and password. Passwords and PINs are stored scrambled: even you can't read them, only reset them.

## 4. What it is made with

All of it is free to use and sell with. Nothing has a monthly fee.

| Name | Used for |
|---|---|
| **JavaScript** | The language everything is written in |
| **React** | Building the screens |
| **Vite** | Packing the screens so they load fast |
| **Node.js** | Running JavaScript on the computer, outside the browser |
| **Express** | Receiving requests on the server |
| **PostgreSQL** | The database. On your computer a small built-in copy (PGlite) does the same work |
| **PDF.js** | Opening and showing PDFs |
| **pdf-lib** | Making the print-ready PDF |

About 20,000 lines of code, plus about 190 automatic tests.

## 5. Where things are

```
printhub/
├─ start-printhub.bat          starts everything
├─ README.md                   set up and run
├─ docs/                       these guides
├─ server/                     THE MANAGER
│  ├─ src/modules/             one folder per subject: orders, money, customers, shop…
│  ├─ src/schema.js            the list of tables in the database
│  ├─ data/                    ★ your orders, customers, money
│  └─ uploads/                 ★ customers' designs
└─ tools/imposition/digital-printer/
   ├─ engine/core/             prices, sizes, products, opening hours
   ├─ engine/tools/            cards, booklets, numbered books, banners…
   └─ frontend/src/
      ├─ products/             the ordering screen
      ├─ screens/              shop front, My orders, tracking
      ├─ staff/                the shop's side
      └─ tools/                the operator's print tools
```

★ = your data. It is only on your computer, never on GitHub.

Prices, products, areas, hours and staff are **not** in the code. You change them on the screen.

## 6. How it gets built

1. You say what you want, or what is wrong.
2. Claude writes it on a **branch**: a separate copy, so the working version stays safe.
3. **Tests** run by themselves. Example: "100 cards on both sides must cost 380." If a change breaks that, the test turns red.
4. Claude opens a **pull request** (PR): a package with the change, an explanation and instructions for Copilot.
5. Copilot puts it on your computer. **You** try it. A test can't feel the paper or see that a button is confusing.
6. When you say it works, it is **merged** into the main version.

## 7. Words you will hear

| Word | Meaning |
|---|---|
| Repository (repo) | The project folder with its whole history, on GitHub |
| Branch | A separate copy to work on |
| Commit | One saved step, with a note |
| Pull | Get the newest version |
| Merge | Put a finished branch into the main version |
| Localhost | "This same computer" |
| Port (5181) | The door number PrintHub listens on |
| API | The list of things you can ask the server |
| Hosting | Running PrintHub on a computer on the internet, day and night |
| Imposition | Placing many pages or cards on one big sheet |
| Bleed | Extra colour past the cut, so no white line shows |
| Work and turn | Front and back on the same sheet; turn it and print again |

# PrintHub

An online print shop and print tools in one program. Customers choose a product, see the price, send their design and order from their phone. The shop checks, prints, takes payment and hands over. PrintHub also lays the designs out on the big sheet, ready for the printer.

| Read this | For |
|---|---|
| **This page** | Setting up, running, backup, problems |
| [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) | How the software is made and how it works, in simple words |
| [docs/NEXT-STEPS.md](docs/NEXT-STEPS.md) | What to do next, in order |
| [LOCAL-TEST.md](LOCAL-TEST.md) | The full test list (52 steps) |
| [docs/DEVELOPERS.md](docs/DEVELOPERS.md) | For Copilot and programmers |

---

## 1. Set up (once, about 15 minutes)

You need a Windows computer, internet for the first start, and Wi-Fi if you want to test with a phone.

**Step 1. Install two free programs**

1. **Node.js** from https://nodejs.org: take the one marked **LTS**. It runs PrintHub.
2. **Git** from https://git-scm.com: it gets the newest version of PrintHub.

Click Next until they finish. Then close every PowerShell window and open a new one. Check:

```powershell
node -v
git --version
```

Both must answer with a number. `node -v` must be **v22.13 or higher**.

**Step 2. Get PrintHub**

```powershell
cd $HOME
git clone https://github.com/benru254/printhub.git
cd printhub
git switch claude/customer-side
```

This puts it in `C:\Users\YOUR-NAME\printhub`. Do not move it into OneDrive, Google Drive or Dropbox: they copy the database while it is in use, and that can break it.

Already have the folder? Open PowerShell inside it and do this instead:

```powershell
git fetch
git switch claude/customer-side
git pull
```

> **Do not skip `git switch`.** The main version on GitHub is still the very first one and has no start file. The newest work is on `claude/customer-side` until it is merged.

**Step 3. Start it**

Open the `printhub` folder and double-click **`start-printhub.bat`**. The first start takes a few minutes. Wait for:

```
PrintHub is running.

  On this computer:         http://localhost:5181
  On a phone (same Wi-Fi):  http://192.168.x.x:5181

  FIRST-TIME SETUP: open the staff side and make the owner account with this code:

      SETUP CODE  12345678
```

**Step 4. Make your owner account**

1. Open **http://localhost:5181/#/staff**
2. Type the setup code from the black window, your name, a username and a password.

The code is only needed once.

**Step 5. Put in your shop**

On the staff side:

1. **Shop & prices:** shop name, WhatsApp number, address, opening hours, how customers pay (Till, Paybill or Pochi) and the deposit %.
2. **Prices:** many prices are only examples. Put in your own. Use "Test a price before you save" at the bottom.
3. **Delivery areas** and **Faster than normal** (same day): your real areas, times and prices.
4. **Products:** switch off what you do not sell.
5. Printer button (top right, in Pro): your printer's margins, and SRA3 as the usual sheet. Then Shop & prices → **Publish this computer's printers to customers**.

---

## 2. Every day

| To do this | Do this |
|---|---|
| **Start** | Double-click `start-printhub.bat`. Leave the black window open |
| **Customer side** | http://localhost:5181 |
| **Shop side** | http://localhost:5181/#/staff |
| **On a phone** | Same Wi-Fi, then type the "On a phone" address from the window, with `http://` |
| **Stop** | Click the black window and press **Ctrl + C** |

The phone address can change when the Wi-Fi restarts. Always use the one in the window.

---

## 3. Get a newer version

1. Stop PrintHub (Ctrl + C).
2. Make a backup (below).
3. In the `printhub` folder: `git pull`
4. Double-click `start-printhub.bat`.

Your orders, customers and prices stay. The program updates its database by itself.

---

## 4. Backup: do this every evening

Everything you own is in two folders:

| Folder | What is in it |
|---|---|
| `server\data` | Orders, customers, payments, prices, staff |
| `server\uploads` | The designs customers sent |

1. **Stop PrintHub first.** A copy made while it runs can be broken.
2. Copy both folders to a flash disk or Google Drive, in a folder with today's date.

**To restore:** stop PrintHub, delete the two folders, put the copies back, start. The same way moves PrintHub to another computer. (`uploads` only exists after the first file was sent.)

GitHub does **not** hold this data, only the program. No backup means no way back when the disk dies.

---

## 5. When something goes wrong

| You see | Do this |
|---|---|
| `Node.js is not installed` | Step 1, then open a new window |
| No `start-printhub.bat` in the folder | `git switch claude/customer-side` |
| `PrintHub is already running in another window` | Use that window, or close it first |
| The shop server is not running / error 502 | The black window is closed: start PrintHub. Use the address ending in **5181**, not 5180 |
| Phone cannot open it | Same Wi-Fi? `http://`, not `https://`? Then: Start → "Allow an app through Windows Firewall" → Node.js → tick **Private** |
| `Cannot connect to PostgreSQL` | Delete the file `server\.env` and start again |
| Forgot the owner password | Stop PrintHub. In the `server` folder: `npm run reset-password`, then `npm run reset-password -- YOURNAME` |
| A customer forgot their PIN | Customers → the customer → **They forgot the PIN** |
| `git pull` says "local changes" | Do not force it. Ask Copilot to show what changed |
| Anything else | Copy the text from the black window and send it to Claude |

**Never** delete `server\data` to solve a problem. That is your shop.

Start from nothing after testing? Stop PrintHub, make a backup, then delete `server\data` and `server\uploads`.

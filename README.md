# SahiBill: is your UP electricity bill correct?

SahiBill checks a domestic electricity bill from Uttar Pradesh line by line. It says what went wrong, in Hindi or English, and writes the complaint letter.

**Live demo:** https://hi-na-2004.github.io/sahibill/

Made for Hack Uttar Pradesh 2026, track **AI for Bharat & Vernacular Tech**.

## What it does
- Recalculates units, energy charge, fixed charge, FPPAS, electricity duty and the total
- Names the likely cause: units that differ from the meter, one month of slabs used for a longer bill, the wrong urban/rural rate, a missed lifeline rate, a different sanctioned load, or a wrong total
- Reads the result aloud where the device has a Hindi voice
- Writes a complaint letter that cites clause 6.5 of the UP Electricity Supply Code, 2005
- Works offline after the first visit. Bill details never leave the device

## Run it
```
npm start      # then open http://localhost:8000
npm test       # 18 tests, needs Node 22, nothing to install
```
It is a static site, so GitHub Pages can host it as it is.

## How it works
| File | Job |
| --- | --- |
| `engine.js` | Tariff table, bill calculation and cause detection. No browser code, so it can be tested alone |
| `text.js` | All Hindi and English text |
| `app.js` | Form, result, letter, read-aloud |
| `sw.js` | Offline copy |

The checks are fixed rules, not a language model. A bill has one right answer, and every result can be traced to a published rate.

## Sources
- Slab rates and fixed charges: [UPPCL notice of the approved FY 2026-27 schedule](https://www.dvvnl.org/UploadFiles/tariffPlan/Press%20English_FY%202026-27.pdf), LMV-1, "tariff payable"
- Disputed bills: [UP Electricity Supply Code 2005, clause 6.5](https://uperc.org/App_File/U-P-ElectricitySupplyCode2005upto12thAmendment-pdf323201825406PM.pdf)
- FPPAS, August to December 2026: rates reported in the news. The bill's own rate can be typed in
- Electricity duty: 5% on energy, fixed charge and FPPAS

## Limits
- Domestic connections of the state distribution companies only, for bills from August 2026
- Billing periods are rounded to whole months. A company may spread slabs by day
- Prepaid rebates, solar net metering and excess-demand charges are not checked
- Not yet tested on real consumers' bills. The three sample bills are made up
- The result is an estimate, not a decision. SahiBill is not an official UPPCL service

## Open-source used
None at run time. Tests use Node's built-in test runner. MIT licence.

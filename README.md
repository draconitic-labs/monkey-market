# Monkey Market for a class

A market that a whole class trades in at once, by phone. Traders who name random prices sit in the empty seats.

Start a room: <https://draconitic.com/monkey-market/>

The teacher's screen shows a four-letter code and a QR code. Up to 60 students join, and each gets a seat number and four units to buy or sell. When the round ends, the screen shows how much of the possible money the market made, then runs the same market again with nobody in it but the random traders. The trades can be saved as CSV.

It's the experiment from Gode and Sunder, [“Allocative Efficiency of Markets with Zero-Intelligence Traders”](https://doi.org/10.1086/261868) (1993), with people let in.

## The market

- A unit trades the moment a bid meets an ask, at whichever price was there first. Every trade clears the board.
- A new bid or ask has to beat the one standing.
- There are at least five traders on each side. Each random trader names any price that wouldn't lose it money. Students can trade at a loss, and are warned first.
- “Same market again” keeps everyone on their side. “New market” swaps the sides.

## What it keeps

A phone makes up a random word to hold its seat. The room stores that word, the seat number and the trades, and is deleted about six hours after the last round, once everyone has left. It never asks for a name.

## Run it yourself

It's one Cloudflare Worker with a Durable Object for each room, and fits the free plan. You need Node.js 22 or later.

```sh
npx wrangler dev        # http://localhost:8787
npx wrangler deploy
```

Before you deploy, put your own address in the `connect-src` line of `pages/_headers`.

With the server running, this fills a room with 28 made-up students and plays three rounds, which takes about two and a half minutes:

```sh
node test/class.mjs http://localhost:8787 28 60
```

`test/crash.mjs` opens a round and writes a file once six trades are in. Stop the server at that point and start it again: the round carries on and closes on time.

## License

MIT. `pages/qrcode.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT). The typeface is Public Sans, under the SIL Open Font License.

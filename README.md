# Sights in Sound — home page

The home page for the three audio tools, served by GitHub Pages at https://sightsinsound.com/ (custom domain, set by the `CNAME` file; the old https://sightsinsound.github.io/ address forwards there). This repo is the account's user site, `sightsinsound.github.io`. It links each product to its own site and its Gumroad page:

| Product | Site | Gumroad |
|---|---|---|
| Rekit | https://sightsinsound.com/rekit-site/ | https://sightsound.gumroad.com/l/rekit |
| Arrangement Labeler | https://sightsinsound.com/arrangement-labeler-site/ | https://sightsound.gumroad.com/l/arrangement-labeler |
| MixRef | https://sightsinsound.com/mixref-site/ | https://sightsound.gumroad.com/l/mixref |

One static `index.html` with inline CSS; images in `assets/` are copies from the product sites (`cover.png` is the 1200×630 link preview). Prices ($10 each) appear on each card's buy button and details line, and in "Pay once": change them there if they change on Gumroad.

Preview: `python3 -m http.server 8792` and open http://localhost:8792.

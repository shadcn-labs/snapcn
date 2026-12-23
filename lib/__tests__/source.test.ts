import { describe, expect, it } from "vitest";
import {
  attributionFrom,
  attributionOf,
  FIRST_COOKIE,
  LAST_COOKIE,
  REF_COOKIE,
  refsOf,
  scrubEmail,
  sourceOf,
  withRef,
} from "../source";

const HOME = "https://snapcn.dev/";
const source = (href: string, referrer = "") =>
  sourceOf(href, referrer)?.source ?? null;

describe("sourceOf", () => {
  it("names a referrer", () => {
    expect(source(HOME, "https://t.co/abc")).toBe("x");
    expect(source(HOME, "https://www.google.co.in/")).toBe("google");
    expect(source(HOME, "https://old.reddit.com/r/x")).toBe("reddit");
    expect(source(HOME, "https://www.blog.example/post")).toBe("blog.example");
    expect(sourceOf(HOME, "https://t.co/abc")?.medium).toBe("referral");
  });

  it("lets a tag beat the referrer", () => {
    expect(source(`${HOME}?ref=foo`)).toBe("foo");
    expect(source(`${HOME}?utm_source=TW`, "https://google.com/")).toBe("x");
    expect(
      sourceOf(
        `${HOME}docs?utm_source=acme&utm_medium=partner&utm_campaign=x`,
        "",
        new Date("2026-12-23T10:00:00Z"),
      ),
    ).toMatchObject({
      source: "acme",
      medium: "partner",
      campaign: "x",
      landing: "/docs",
      at: "2026-12-23",
    });
  });

  it("is null for direct, our own pages, checkout and Google sign-in", () => {
    expect(source(HOME)).toBeNull();
    expect(source(HOME, "https://snapcn.dev/docs")).toBeNull();
    expect(
      source("http://localhost:3000/", "http://localhost:3000/a"),
    ).toBeNull();
    expect(source(HOME, "https://checkout.dodopayments.com/s")).toBeNull();
    expect(source(HOME, "https://accounts.google.com/")).toBeNull();
  });

  it("keeps a partner's ref when a newsletter tool adds its own utm_source", () => {
    expect(source(`${HOME}?ref=acme&utm_source=beehiiv&utm_medium=email`)).toBe(
      "acme",
    );
    expect(source(`${HOME}?utm_source=beehiiv&ref=acme`)).toBe("acme");
    // Our own button is not a source, so the campaign behind it still is.
    expect(source(`${HOME}?ref=nudge&utm_source=beehiiv`)).toBe("beehiiv");
  });

  it("does not read our own ?ref= buttons as a source", () => {
    const href = `${HOME}docs/pricing?ref=sale_banner`;
    expect(source(href)).toBeNull();
    expect(source(href, "https://t.co/abc")).toBe("x");
  });
});

it("remembers the last affiliate links, newest first", () => {
  expect(withRef(`${HOME}?ref=Acme`, undefined)).toBe("acme");
  expect(withRef(`${HOME}?ref=zed`, "acme")).toBe("zed,acme");
  expect(withRef(`${HOME}?ref=acme`, "zed%2Cacme")).toBe("acme,zed");
  expect(withRef(`${HOME}?ref=dd`, "a1,b1,c1")).toBe("dd,a1,b1");
  // Nobody's: our own buttons, a site, a campaign, no tag at all.
  for (const query of ["?ref=nudge", "?ref=a.co", "?utm_source=acme", ""])
    expect(withRef(`${HOME}${query}`, "acme"), query).toBeNull();
  expect(refsOf('zed,<script>,"x",acme')).toEqual(["zed", "acme"]);
  expect(refsOf("%")).toEqual([]);
});

it("survives cookies -> payment metadata -> webhook", () => {
  const jar = new Map([
    [
      FIRST_COOKIE,
      { value: '{"source":"x","landing":"/","at":"2026-12-01","medium":5}' },
    ],
    [
      LAST_COOKIE,
      { value: encodeURIComponent('{"source":"acme","campaign":"y"}') },
    ],
    [REF_COOKIE, { value: "acme" }],
  ]);
  const metadata = attributionFrom(jar);
  expect(metadata).toEqual({
    source: "x",
    landing: "/",
    first_seen: "2026-12-01",
    last_source: "acme",
    last_campaign: "y",
    ref: "acme",
  });
  // Who is owed for it is between Dodo and the partner's page, not a chart.
  const { ref, ...charted } = metadata;
  expect(ref).toBe("acme");
  expect(attributionOf({ ...metadata, user_id: "u", product: "p" })).toEqual(
    charted,
  );
  expect(attributionFrom(new Map([[FIRST_COOKIE, { value: "junk" }]]))).toEqual(
    {},
  );
});

it("takes the email out of a URL and leaves the rest", () => {
  expect(scrubEmail("https://s.dev/a?email=a%40b.c&x=1#h")).toBe(
    "https://s.dev/a?x=1#h",
  );
  expect(scrubEmail("https://s.dev/a?x=1&email=a@b.c")).toBe(
    "https://s.dev/a?x=1",
  );
  expect(scrubEmail("https://s.dev/a?email=a@b.c#h")).toBe("https://s.dev/a#h");
});

import fs from "node:fs/promises";
import path from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { createServer } from "vite";

const SITE_URL = "https://zentrixopportunities.com";
const outputRoot = path.resolve("dist");
const templatePath = path.join(outputRoot, "index.html");

const routes = [
  {
    path: "/insights",
    title: "ZENTRIX Insights | Technology Hiring & Developer Guides",
    description: "Practical guides for hiring freelance developers, planning technology projects, building developer portfolios, and collaborating with remote teams.",
    component: "insights",
  },
  {
    path: "/insights/how-to-hire-a-freelance-developer",
    title: "How to Hire a Freelance Developer for Your Project | ZENTRIX Insights",
    description: "A practical guide to defining scope, assessing portfolios, comparing proposals, and agreeing on delivery milestones when hiring a freelance developer.",
    component: "article",
    schemaType: "Article",
  },
  {
    path: "/insights/build-a-strong-developer-portfolio",
    title: "How to Build a Strong Developer Portfolio | ZENTRIX Insights",
    description: "Learn how to present software projects, explain your contribution, document technical decisions, and make a developer portfolio useful to clients and hiring teams.",
    component: "article",
    schemaType: "Article",
  },
  {
    path: "/insights/write-a-clear-technology-project-brief",
    title: "How to Write a Clear Technology Project Brief | ZENTRIX Insights",
    description: "A step-by-step framework for describing project goals, users, features, constraints, budget, deadlines, and acceptance criteria before hiring technology talent.",
    component: "article",
    schemaType: "Article",
  },
  {
    path: "/insights/prepare-for-remote-software-projects",
    title: "How to Prepare for a Successful Remote Software Project | ZENTRIX Insights",
    description: "Practical advice on communication, documentation, access management, feedback cycles, and handover for distributed software teams.",
    component: "article",
    schemaType: "Article",
  },
  {
    path: "/technology-talent/kenya",
    title: "Technology Freelance Opportunities in Kenya | ZENTRIX",
    description: "Explore technology project opportunities and developer portfolios in Kenya, and learn how local clients and independent professionals can work together remotely.",
    component: "guide",
  },
  {
    path: "/technology-talent/africa",
    title: "Remote Technology Talent Across Africa | ZENTRIX",
    description: "Discover how companies and independent technology professionals across Africa can collaborate on software, data, cloud, design, and digital product projects.",
    component: "guide",
  },
  {
    path: "/insights/find-global-remote-technology-opportunities",
    title: "How to Find Global Remote Technology Opportunities | ZENTRIX Insights",
    description: "A practical guide to finding international software, data, cloud, AI, cybersecurity, and product projects and preparing to work with clients across borders.",
    component: "article",
    schemaType: "Article",
  },
  {
    path: "/technology-talent/north-america",
    title: "Remote Technology Projects & Talent in North America | ZENTRIX",
    description: "Explore remote software, product, data, cloud, and cybersecurity project collaboration across the United States, Canada, and North America.",
    component: "guide",
  },
  {
    path: "/technology-talent/europe",
    title: "Remote Technology Projects & Talent in Europe | ZENTRIX",
    description: "Discover remote software development, product design, data, cloud, and cybersecurity project collaboration across Europe.",
    component: "guide",
  },
  {
    path: "/technology-talent/asia-pacific",
    title: "Remote Technology Projects & Talent in Asia-Pacific | ZENTRIX",
    description: "Connect with technology professionals and clients for software, AI, cloud, data, and digital product projects across Asia-Pacific.",
    component: "guide",
  },
  {
    path: "/technology-talent/latin-america",
    title: "Remote Technology Projects & Talent in Latin America | ZENTRIX",
    description: "Explore remote software, design, data, cloud, and digital product collaboration opportunities across Latin America.",
    component: "guide",
  },
  {
    path: "/technology-talent/middle-east",
    title: "Remote Technology Projects & Talent in the Middle East | ZENTRIX",
    description: "Discover cross-border technology project collaboration in the Middle East, including software, cloud, data, cybersecurity, and product design.",
    component: "guide",
  },
  {
    path: "/technology-talent/global",
    title: "Global Technology Freelance Projects & Talent | ZENTRIX",
    description: "Connect with independent technology professionals and clients for software development, product design, data, AI, cloud, and cybersecurity projects around the world.",
    component: "guide",
  },
];

function escapeAttribute(value) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function buildHead(template, route) {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta\s+name="description"[^>]*>/gi, "")
    .replace(/<meta\s+name="robots"[^>]*>/gi, "")
    .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, "")
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>/gi, "");

  const canonical = new URL(route.path, SITE_URL).toString();
  const title = escapeAttribute(route.title);
  const description = escapeAttribute(route.description);
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    '<meta name="robots" content="index,follow,max-image-preview:large" />',
    `<link rel="canonical" href="${canonical}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
  ];

  if (route.schemaType) {
    const schema = {
      "@context": "https://schema.org",
      "@type": route.schemaType,
      headline: route.title.replace(/ \| ZENTRIX Insights$/, ""),
      description: route.description,
      mainEntityOfPage: canonical,
      publisher: {
        "@type": "Organization",
        name: "ZENTRIX",
        url: `${SITE_URL}/`,
      },
    };
    const safeJson = JSON.stringify(schema).replaceAll("<", "\\u003c");
    head.push(`<script type="application/ld+json">${safeJson}</script>`);
  }

  return html.replace("</head>", `  ${head.join("\n  ")}\n  </head>`);
}

async function main() {
  const template = await fs.readFile(templatePath, "utf8");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const [insightsModule, guideModule, contextModule] = await Promise.all([
      vite.ssrLoadModule("/src/pages/InsightsPage.tsx"),
      vite.ssrLoadModule("/src/pages/TalentGuidePage.tsx"),
      vite.ssrLoadModule("/src/context/MarketplaceContext.tsx"),
    ]);

    const components = {
      insights: insightsModule.InsightsPage,
      article: insightsModule.default,
      guide: guideModule.default,
    };
    const MarketplaceProvider = contextModule.MarketplaceProvider;

    for (const route of routes) {
      const Page = components[route.component];
      if (!Page) throw new Error(`Missing prerender component for ${route.path}`);

      const app = React.createElement(
        MarketplaceProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: [route.path] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path:
                route.component === "article"
                  ? "/insights/:slug"
                  : route.component === "guide"
                    ? "/technology-talent/:region"
                    : route.path,
              element: React.createElement(Page),
            }),
          ),
        ),
      );
      const markup = renderToString(app);
      if (!markup.includes("<h1")) {
        throw new Error(`Prerendered page has no main heading: ${route.path}`);
      }

      const html = buildHead(template, route).replace(
        '<div id="root"></div>',
        `<div id="root">${markup}</div>`,
      );
      if (!html.includes(`<title>${escapeAttribute(route.title)}</title>`)) {
        throw new Error(`Missing page title in generated HTML: ${route.path}`);
      }

      const destination = path.join(outputRoot, route.path.replace(/^\//, ""), "index.html");
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, html, "utf8");
      console.log(`Prerendered ${route.path}`);
    }
  } finally {
    await vite.close();
  }
}

main().catch((error) => {
  console.error("Public-page prerendering failed:", error);
  process.exitCode = 1;
});

import { docs } from "collections/server";
import type { MetaData, PageData, Source } from "fumadocs-core/source";
import { type InferPageType, loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";
import type { DocData, DocMethods } from "fumadocs-mdx/runtime/types";

import { docsContentRoute, docsImageRoute, docsRoute } from "./shared";

type DocsPageData = PageData &
	DocData &
	DocMethods & {
		full?: boolean;
	};

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
	baseUrl: docsRoute,
	source: docs.toFumadocsSource() as Source<{
		pageData: DocsPageData;
		metaData: MetaData;
	}>,
	plugins: [lucideIconsPlugin()],
});

export function getPageImage(page: InferPageType<typeof source>) {
	const segments = [...page.slugs, "image.webp"];

	return {
		segments,
		url: `${docsImageRoute}/${segments.join("/")}`,
	};
}

export function getPageMarkdownUrl(page: InferPageType<typeof source>) {
	const segments = [...page.slugs, "content.md"];

	return {
		segments,
		url: `${docsContentRoute}/${segments.join("/")}`,
	};
}

export async function getLLMText(page: InferPageType<typeof source>) {
	const processed = await page.data.getText("processed");

	return `# ${page.data.title} (${page.url})

${processed}`;
}

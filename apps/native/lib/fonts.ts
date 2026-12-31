/// <reference types="expo/types" />
/**
 * The typefaces, named by the job each does. Nothing is bold. Alliance No.2 is
 * a paid typeface, so its files are kept out of the public repository; without
 * them Geist Mono stands in and the app still builds.
 */
import { GeistMono_300Light } from "@expo-google-fonts/geist-mono/300Light";
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import type { FontSource } from "expo-font";

const licensed = require.context(
	"../assets/fonts/licensed",
	false,
	/-(?:italic|regular)\.woff2$/u
);

const alliance = (style: string, standIn: FontSource): FontSource => {
	const file = `./alliance-no2-${style}.woff2`;
	return licensed.keys().includes(file) ? licensed(file) : standIn;
};

/** Each name is a `font-*` class in global.css. */
export const FONTS = {
	PinfireAside: alliance("italic", GeistMono_300Light),
	PinfireBody: alliance("regular", GeistMono_300Light),
	PinfireData: GeistMono_300Light,
	PinfireLabel: GeistMono_400Regular,
};

/** Runs hooks without a screen or a phone, for testing. */
import { act, createElement, useLayoutEffect } from "react";
import type { AppStateStatus } from "react-native";
import { createRoot } from "test-renderer";
import { onTestFinished } from "vitest";

import { lastOf } from "./last-of";

// React only waits for what a test does when it's told it's in one.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Does something, and waits for React and any answers that are ready. */
export const settled = (change: () => void) =>
	act(async () => {
		change();
		await Promise.resolve();
	});

interface HostProps<Given, Result> {
	given: Given;
	onShow: (result: Result) => void;
	useHook: (given: Given) => Result;
}

/** What a hook runs in. React can run it again before there's anything to show. */
function Host<Given, Result>({
	given,
	onShow,
	useHook,
}: HostProps<Given, Result>) {
	const result = useHook(given);
	useLayoutEffect(() => onShow(result));
	return null;
}

/**
 * Starts a hook, and stops it when the test ends. `all` has everything it gave a
 * screen to show, the latest last.
 */
export const runHook = async <Given, Result>(
	useHook: (given: Given) => Result,
	first: Given
) => {
	const all: Result[] = [];
	const onShow = (result: Result) => {
		all.push(result);
	};
	const root = createRoot();
	const render = (given: Given) =>
		settled(() =>
			root.render(
				createElement(Host<Given, Result>, { given, onShow, useHook })
			)
		);
	const stop = () => settled(() => root.unmount());
	onTestFinished(stop);
	await render(first);
	return { all, latest: () => lastOf(all), render, stop };
};

type Listener = (state: AppStateStatus) => void;
const listeners = new Set<Listener>();

/** Takes the place of React Native's own. */
export const AppState = {
	addEventListener: (_: "change", listener: Listener) => {
		listeners.add(listener);
		return { remove: () => listeners.delete(listener) };
	},
};

const tell = async (...states: AppStateStatus[]) => {
	for (const state of states) {
		// biome-ignore lint/performance/noAwaitInLoops: each is its own event
		await settled(() => {
			for (const listener of [...listeners]) {
				listener(state);
			}
		});
	}
};

/** What iOS says as the phone locks, or the rider goes to another app. */
export const leave = () => tell("inactive", "background");
/** It says nothing in between, such as when the phone unlocks. */
export const comeBack = () => tell("active");
/** Over the app and gone again, such as Control Centre or a prompt. */
export const glanceAway = () => tell("inactive", "active");

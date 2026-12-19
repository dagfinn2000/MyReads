"use client";

import { useMemo } from "react";
import { usePreferences } from "@/components/preferences-provider";
import { ownThemeRefs, type OwnThemeRef } from "@/lib/own-themes";
import { THEMES, ownThemeDefs, type ThemeDef } from "@/lib/themes";

/**
 * Every theme the reader can pick: their own (Look > Theme > Your own
 * themes) and then the built-in ones. Outside the signed-in app (the
 * sign-in page) there are no own themes.
 */
export function useAllThemes(): { all: ThemeDef[]; own: ThemeDef[]; refs: OwnThemeRef[] } {
  const { ownThemes } = usePreferences();
  return useMemo(() => {
    const own = ownThemeDefs(ownThemes);
    return { all: [...own, ...THEMES], own, refs: ownThemeRefs(ownThemes) };
  }, [ownThemes]);
}

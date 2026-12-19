"use client";

import { useRef, useTransition } from "react";
import { LayoutGrid, ListChecks } from "lucide-react";
import { saveLibraryView } from "@/lib/actions/library-view";
import { CARD_SIZES, DENSITIES, type LibraryDisplay } from "@/lib/library-view";
import { CARD_DETAILS_EVENT, DENSITY_LABELS, SIZE_LABELS } from "@/components/card-details-dialog";
import { saving } from "@/lib/save-failure";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * The library's View menu: grid or list, cover size, how close the books
 * sit, card style, 3D covers, and "Choose what cards show", which opens
 * the dialog of details (components/card-details-dialog.tsx). Saved on the
 * account like the sort, and applied by the server, whose reply to the
 * save brings the page drawn again — so the menu only saves. 3D covers
 * also show at once, since they live on <html>.
 */
export function LibraryViewMenu({
  display,
}: {
  display: LibraryDisplay;
  /** Left for callers; the dialog knows whether ratings are on. */
  ratings?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  // The details dialog is opening: the menu leaves the focus to it.
  const opening = useRef(false);

  function save(patch: Partial<LibraryDisplay>) {
    if (patch.cover3d !== undefined) {
      document.documentElement.toggleAttribute("data-cover-3d", patch.cover3d);
    }
    // The action's reply brings the page drawn the new way.
    startTransition(async () => {
      await saving(saveLibraryView(patch));
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="shrink-0"
          title="View: layout, cover size, card style, card details"
          disabled={pending}
          data-view-menu-trigger=""
        >
          <LayoutGrid />
          <span className="sr-only">View options</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto"
        onCloseAutoFocus={(e) => {
          if (opening.current) {
            opening.current = false;
            e.preventDefault();
          }
        }}
      >
        <DropdownMenuLabel>Layout</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={display.layout}
          onValueChange={(v) => save({ layout: v as LibraryDisplay["layout"] })}
        >
          <DropdownMenuRadioItem value="grid">Grid</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="list">List</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>

        {display.layout === "grid" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Cover size</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={display.cardSize}
              onValueChange={(v) => save({ cardSize: v as LibraryDisplay["cardSize"] })}
            >
              {CARD_SIZES.map((size) => (
                <DropdownMenuRadioItem key={size} value={size}>
                  {SIZE_LABELS[size]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>

            <DropdownMenuSeparator />
            <DropdownMenuLabel>Style</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={display.cardStyle}
              onValueChange={(v) => save({ cardStyle: v as LibraryDisplay["cardStyle"] })}
            >
              <DropdownMenuRadioItem value="cards">Cards</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="covers">Covers only</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="shelf">Bookshelf</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="spines">Spines</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={display.cover3d}
          onCheckedChange={(c) => save({ cover3d: c === true })}
          onSelect={(e) => e.preventDefault()}
        >
          3D covers
        </DropdownMenuCheckboxItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>Density</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={display.density}
          onValueChange={(v) => save({ density: v as LibraryDisplay["density"] })}
        >
          {DENSITIES.map((d) => (
            <DropdownMenuRadioItem key={d} value={d}>
              {DENSITY_LABELS[d]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            opening.current = true;
            window.dispatchEvent(new Event(CARD_DETAILS_EVENT));
          }}
        >
          <ListChecks />
          Choose what cards show…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

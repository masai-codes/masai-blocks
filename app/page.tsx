"use client"

import dynamic from "next/dynamic"
import { Suspense, useEffect, useMemo } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { BadgeShowcase } from "@/app/components/badge-showcase"
import { ButtonPlayground } from "@/app/components/button-playground"
import { CheckboxPlayground } from "@/app/components/checkbox-playground"
import { MasaiChipsPlayground } from "@/app/components/masai-chips-playground"
import { MasaiPaginationPlayground } from "@/app/components/masai-pagination-playground"
import { MasaiDateSelectionPlayground } from "@/app/components/masai-date-selection-playground"
import { MasaiInputPlayground } from "@/app/components/masai-input-playground"
import { MasaiTabPlayground } from "@/app/components/masai-tab-playground"
import { ClubCardPlayground } from "@/app/components/club-card-playground"
import { ColorsPlayground } from "@/app/components/colors-playground"
import { DiscussionPostCardPlayground } from "@/app/components/discussion-post-card-playground"
import { DocumentationPlayground } from "@/app/components/documentation-playground"
import { MasaiDropdownCheckboxFilterPlayground } from "@/app/components/masai-dropdown-checkbox-filter-playground"
import { EventCardPlayground } from "@/app/components/event-card-playground"
import { HomePageHeader } from "@/app/components/home-page-header"
import { MasaiDrawerPlayground } from "@/app/components/masai-drawer-playground"
import { MasaiTabsPlayground } from "@/app/components/masai-tabs-playground"
import { RadioPlayground } from "@/app/components/radio-playground"
import { ScrollingBannerPlayground } from "@/app/components/scrolling-banner-playground"
import { MeetingControlsBarPlayground } from "@/app/components/meeting-controls-bar-playground"
import { MeetingParticipantTilePlayground } from "@/app/components/meeting-participant-tile-playground"
import { MeetingRoomPlayground } from "@/app/components/meeting-room-playground"
import { MeetingVideoGridPlayground } from "@/app/components/meeting-video-grid-playground"
import { TabNavbarPlayground } from "@/app/components/tab-navbar-playground"
import { ToastPlayground } from "@/app/components/toast-playground"
import { TooltipPlayground } from "@/app/components/tooltip-playground"
import { TypographyPlayground } from "@/app/components/typography-playground"

/** Client-only: avoids hydration mismatches when extensions inject attributes into `<a>` before React loads. */
const MasaiBreadcrumbPlayground = dynamic(
  () =>
    import("@/app/components/masai-breadcrumb-playground").then((mod) => ({
      default: mod.MasaiBreadcrumbPlayground,
    })),
  {
    ssr: false,
    loading: () => (
      <div
        className="min-h-[160px] rounded-lg border border-dashed border-muted-foreground/25 bg-muted/20"
        aria-hidden
      />
    ),
  },
)

function HomeContent() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const activeSection = searchParams.get("component") ?? "meeting-room"

  const playgroundSections = useMemo(
    () => [
      {
        id: "colors",
        label: "Colors",
        headingId: "colors-heading",
        description: "Core color scales used across Masai blocks.",
        content: <ColorsPlayground />,
      },
      {
        id: "typography",
        label: "Typography",
        headingId: "typography-heading",
        description: "All supported typography tokens and their rendered preview.",
        content: <TypographyPlayground />,
      },
      {
        id: "button",
        label: "Button",
        headingId: "button-heading",
        description: "All button types, sizes, icon directions, icon-only and disabled variants.",
        content: <ButtonPlayground />,
      },
      {
        id: "masai-radio",
        label: "Masai Radio",
        headingId: "masai-radio-heading",
        description:
          "MasaiRadioButton and MasaiRadioGroup variants with regular/large sizing and label modes.",
        content: <RadioPlayground />,
      },
      {
        id: "masai-checkbox",
        label: "Masai Checkbox",
        headingId: "masai-checkbox-heading",
        description:
          "MasaiCheckbox and MasaiCheckboxGroup variants with regular/large sizes and label modes.",
        content: <CheckboxPlayground />,
      },
      {
        id: "masai-dropdown-checkbox-filter",
        label: "Masai Dropdown Checkbox Filter",
        headingId: "masai-dropdown-checkbox-filter-heading",
        description:
          "Radix dropdown with checkbox options; controlled value array lifted to parent via onValueChange.",
        content: <MasaiDropdownCheckboxFilterPlayground />,
      },
      {
        id: "masai-chips",
        label: "Masai Chips",
        headingId: "masai-chips-heading",
        description: "Masai chips in regular/large sizes with default, left/right icon and icon-only variants.",
        content: <MasaiChipsPlayground />,
      },
      {
        id: "masai-pagination",
        label: "Masai Pagination",
        headingId: "masai-pagination-heading",
        description:
          "Pagination control with prev/next chevrons, numbered pages, ellipsis truncation, and regular/large sizes.",
        content: <MasaiPaginationPlayground />,
      },
      {
        id: "masai-breadcrumb",
        label: "Masai Breadcrumb",
        headingId: "masai-breadcrumb-heading",
        description:
          "MasaiBreadcrumb builds an accessible ordered trail with optional links, chevron separators, and typography tokens.",
        content: <MasaiBreadcrumbPlayground />,
      },
      {
        id: "masai-tab",
        label: "Masai Tab",
        headingId: "masai-tab-heading",
        description:
          "Single outlined tab item with default/selected states and optional left/right icons.",
        content: <MasaiTabPlayground />,
      },
      {
        id: "masai-input",
        label: "Masai Input",
        headingId: "masai-input-heading",
        description:
          "Outlined text field with optional left/right icons and regular size (more sizes later).",
        content: <MasaiInputPlayground />,
      },
      {
        id: "masai-date-selection",
        label: "Masai Date Selection",
        headingId: "masai-date-selection-heading",
        description:
          "Native date control with optional label and calendar icon — single variation for now.",
        content: <MasaiDateSelectionPlayground />,
      },
      {
        id: "tooltip",
        label: "Tooltip",
        headingId: "tooltip-heading",
        description: "Tooltip directions (top/bottom/left/right) and CTA variant.",
        content: <TooltipPlayground />,
      },
      {
        id: "toast",
        label: "Toast",
        headingId: "toast-heading",
        description: "Toast variants (success/info/alert/generic) with and without CTA.",
        content: <ToastPlayground />,
      },
      {
        id: "club-card",
        label: "Club Card",
        headingId: "club-card-heading",
        description: "Showing 43 club cards in a single horizontal row.",
        content: <ClubCardPlayground cardCount={43} />,
      },
      {
        id: "badge",
        label: "Badges",
        headingId: "badge-heading",
        description: "Variant and style combinations for badge components.",
        content: <BadgeShowcase />,
      },
      {
        id: "event-card",
        label: "Event Card",
        headingId: "event-card-heading",
        description: "Preview event card states and drawer timeline details.",
        content: <EventCardPlayground />,
      },
      {
        id: "documentation-provider",
        label: "Documentation Provider",
        headingId: "documentation-provider-heading",
        description: "Preview how markdown documentation is rendered and consumed.",
        content: <DocumentationPlayground />,
      },
      {
        id: "discussion-post-card",
        label: "Discussion Post Card",
        headingId: "discussion-post-card-heading",
        description: "Interactive post card with voting and responsive reply drawer.",
        content: <DiscussionPostCardPlayground />,
      },
      {
        id: "masai-drawer",
        label: "Masai Drawer",
        headingId: "masai-drawer-heading",
        description:
          "Controlled drawer component with bottom/right/left directions and swipe-close on mobile.",
        content: <MasaiDrawerPlayground />,
      },
      {
        id: "masai-tabs",
        label: "Masai Tabs",
        headingId: "masai-tabs-heading",
        description: "Pill tabs with parent-controlled selected state.",
        content: <MasaiTabsPlayground />,
      },
      {
        id: "scrolling-banner",
        label: "Scrolling Banner",
        headingId: "scrolling-banner-heading",
        description: "Auto-scrolling latest updates notice board with CTA links.",
        content: <ScrollingBannerPlayground />,
      },
      {
        id: "tab-navbar",
        label: "Tab Navbar",
        headingId: "tab-navbar-heading",
        description: "Icon + label row for mobile-style navigation with parent-controlled selection.",
        content: <TabNavbarPlayground />,
      },
      {
        id: "meeting-participant-tile",
        label: "Meeting Tile",
        headingId: "meeting-participant-tile-heading",
        description:
          "Single participant tile: mock or real video slot, mic badge, name overlay, active-speaker ring.",
        content: <MeetingParticipantTilePlayground />,
      },
      {
        id: "meeting-video-grid",
        label: "Meeting Grid",
        headingId: "meeting-video-grid-heading",
        description: "Responsive grid of MeetingParticipantTile rows from a participants array.",
        content: <MeetingVideoGridPlayground />,
      },
      {
        id: "meeting-controls-bar",
        label: "Meeting Controls",
        headingId: "meeting-controls-bar-heading",
        description: "Mic, camera, and leave icon buttons with parent-controlled state.",
        content: <MeetingControlsBarPlayground />,
      },
      {
        id: "meeting-room",
        label: "Meeting Room",
        headingId: "meeting-room-heading",
        description:
          "Composite shell + grid + controls (what host apps target); sub-components above are building blocks.",
        content: <MeetingRoomPlayground />,
      },
    ],
    []
  )

  useEffect(() => {
    const sectionExists = playgroundSections.some((section) => section.id === activeSection)

    if (!sectionExists && playgroundSections.length > 0) {
      const params = new URLSearchParams(searchParams.toString())
      params.set("component", playgroundSections[0].id)
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
      return
    }

    const sectionEl = document.getElementById(activeSection)
    if (!sectionEl) return

    sectionEl.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [activeSection, pathname, playgroundSections, router, searchParams])

  const handleNavItemClick = (sectionId: string) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("component", sectionId)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  return (
    <div className="max-w-7xl mx-auto min-h-svh px-4 py-8">
      <HomePageHeader />
      <main className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="md:sticky md:top-24 md:self-start">
          <nav aria-label="Component playground navigation" className="space-y-1">
            {playgroundSections.map((section) => {
              const isActive = section.id === activeSection

              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => handleNavItemClick(section.id)}
                  className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {section.label}
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="flex flex-col flex-1 gap-8">
          {playgroundSections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 space-y-3"
              aria-labelledby={section.headingId}
            >
              <div className="space-y-1">
                <h2 id={section.headingId} className="text-lg font-semibold">
                  {section.label}
                </h2>
                <p className="text-sm text-muted-foreground">{section.description}</p>
              </div>
              {section.content}
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto min-h-svh max-w-7xl px-4 py-8 text-sm text-muted-foreground">
          Loading playground…
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  )
}

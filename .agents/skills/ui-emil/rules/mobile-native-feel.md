---
title: Feeling native on a phone
tags: mobile, touch, viewport, safe-area
---

## Feeling native on a phone

A handful of declarations decide whether a web app feels installed or embedded. Most reports that "it feels janky on my phone" are not animation problems. They are a tap delay, a grey flash on tap, or a hover state that will not let go.

Each fix is applied where its reason applies, never globally out of habit. They belong in the UI package's base styles and primitives and in the app's root layout, once.

### Rules for all of it

- **Ask the platform, never guess the device.** Capability queries (`hover`, `pointer`), environment insets and viewport units say what the device can do. No user-agent checks, and no screen width as a stand-in for touch.
- **Touch and mouse are not exclusive.** A tablet has a trackpad and a laptop has a touch screen. Write for both at once.
- **Never disable zoom.** `user-scalable=no` and a maximum scale fail accessibility. Fix what caused the zoom.
- **CSS or a meta tag before script.** Nearly every item is one declaration.
- **Device emulation reproduces none of these.** See the last section.

### Symptoms and fixes

| Symptom                                           | Why                                                                          | Fix                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A hover state sticks after a tap                  | Touch has no hover, so the browser applies it on tap and leaves it           | Hover styles under the capability query in `motion-mechanics`. Press feedback through the active state, which every input has                                                                                                                                                                                        |
| A grey or blue flash on tap                       | The browser paints its own highlight on tapped elements                      | Make the tap highlight transparent at the root, and only once every tappable element has its own active state                                                                                                                                                                                                        |
| A full-height layout is too tall                  | The classic viewport unit is the height with the browser chrome collapsed    | The small unit for a hero or first screen. The dynamic unit for an app shell whose document does not scroll (`steady-layout`)                                                                                                                                                                                        |
| The page zooms into an input and stays            | Safari zooms on focus when the input's text is under 16 px                   | Input text of at least 16 px on coarse pointers, as a token                                                                                                                                                                                                                                                          |
| The wrong keyboard, or a vague return key         | The field does not say what it holds                                         | The right type, `inputmode`, `autocapitalize` and `enterkeyhint` per field (`.agents/skills/ui-review/SKILL.md`, "Forms")                                                                                                                                                                                            |
| A tap feels late                                  | The browser waits for a possible double tap, and feedback is tied to release | `touch-action: manipulation` on controls, and the press state on pointer down                                                                                                                                                                                                                                        |
| Pull to refresh takes over a scroll               | Scrolling past the top chains to the page                                    | No overscroll on the root of an app-like screen, and contained overscroll on each inner scroller. Leave it on a scrolling document where refresh is welcome                                                                                                                                                          |
| Content stops short of the notch                  | The page is boxed inside the safe area                                       | The viewport covers the screen, and fixed headers, bottom bars, toasts and sheets pad by the safe-area insets, each with a zero fallback                                                                                                                                                                             |
| A long press selects a button's label             | Control text is selectable                                                   | No selection and no touch callout on controls only. Never on the body: people copy addresses, errors and order numbers                                                                                                                                                                                               |
| A carousel scrolls the page instead               | The browser cannot tell which axis the element owns                          | `touch-action` naming what the browser keeps. Better, native scroll snapping, whose physics beat a hand-built spring                                                                                                                                                                                                 |
| The browser bar or status bar is the wrong colour | One theme colour for both schemes                                            | One `theme-color` per colour scheme, matching the surface at the top of the page, set through the framework's viewport metadata (`.agents/skills/nextjs/SKILL.md`) from the token values. It reaches Chrome on Android and installed apps: from Safari 26, a page open in Safari ignores it                          |
| The keyboard covers a bottom-pinned input         | The keyboard shrinks the visual viewport and not the layout                  | First choice: a layout that does not pin the input to the bottom. Otherwise `interactive-widget=resizes-content` in the viewport metadata, so the dynamic unit follows the keyboard. Chrome on Android has it from 108 and Safari only from 27.3: for older iPhones, position the input from `window.visualViewport` |
| Text inflates in landscape                        | The browser adjusts text size                                                | Text size adjustment fixed at 100% on the root                                                                                                                                                                                                                                                                       |

Two cautions. Never stop overscroll with a touch-move listener that prevents the default: it blocks scrolling and costs frames. And `touch-action: none` only on an element that handles every axis itself, or the user cannot scroll past it.

### Check on hardware

Sticky hover, the tap highlight, the browser bar's effect on height, input zoom, tap delay, overscroll, safe areas and the software keyboard are all behaviours of real devices.

- Open the dev server from a phone on the same network and attach the desktop browser's remote inspector.
- Use a phone a few years old. Try it with the keyboard open and once in landscape.
- Try it installed to the home screen if that is a target: standalone mode changes the viewport, the safe areas and the status bar.

An agent cannot hold a phone. Say which fixes were checked from code and which need a person with a device (`.agents/skills/agent-app-check/SKILL.md`, "Reporting").

# Auth truck — staged implementation

## Phase 1

Implemented the pure state layer from `docs/AUTH_TRUCK_PROMPT.md`. No scene component, CSS, auth form wiring, auth service changes, routing delay, wipe, or new dependencies have been introduced in this phase.

- `loginScene`: email/face snapshots, existing-validator validity, focus flags, boolean password presence, success/error outcome, elapsed unloading/success time and explicit approach-light phase.
- `registrationProgress` / `registrationScene`: five account fields; confirm counts once only when its required validation and password matching both pass. Non-customer roles also count four required business fields. Optional face/website/covered areas do not count.
- `cargoFor`: frozen cargo orders for Customer, Company, ServiceProvider and DeliveryCompany.
- Times are explicit inputs. There is no `Date`, timer, subscription, browser access, password text, validation replacement or authentication call in this module.

TDD: the 56-case spec was written and run first, failing because `scene-state.ts` did not exist; after implementation all 56 tests passed. The full suite passed 539 tests across 78 files, TypeScript passed, and the production build passed without changing budgets. The brief's note about three previous face-auth failures did not reproduce in this run.

The missing `docs/prototypes/auth-truck.html` was restored from the attached HTML. Five missing JavaScript template-literal quote pairs were repaired in that reference copy so it could run; no demo credentials or simulated auth code were copied into the application. The original attachment remains intact. The reference was exercised with an email, empty password focus, navigation and cargo role change, without entering any password or submitting authentication.

Timing clarification for later phases: the brief specifies a departure pose at 1900ms but navigation no later than 1800ms. This phase models the documented 1900ms pose as a pure function only. Actual navigation/guards remain unchanged; reconcile whether the departure must be visible when phase 4 implements success timing, without delaying past the stated navigation cap.

Phase 1 was completed and paused. The user then requested continuation to phase 2.

## Phase 2 — static scene and symbols

Added `AuthSceneComponent` with required `SceneState` input and optional cargo role, inline SVG symbols copied from the supplied prototype, and separate scene/truck stylesheets. Every SVG symbol and gradient uses an instance-unique `rv-auth-*` prefix. Project color variables supply the entire palette; the sole new base color is the requested local `--scene-gold` token. English/Arabic brand labels, subtitles and scene status strings come from ngx-translate. The scene keeps physical LTR coordinates while text has its own translated direction.

There are no transitions, breathing, suspension, timers, input listeners, navigation delays, or auth form connections in this phase. Brake/reverse/door/cargo poses are rendered statically from supplied flags. The component is decorative (`aria-hidden`, no focus targets or live announcements).

Static review route: `/__preview/auth-truck`, available only under Angular development mode. It offers closed doors, cargo inside, and cargo outside snapshots, all four roles, and the existing language/theme services. This is not a login or registration page. The production build was served separately and its router returned the normal 404 page for the preview URL, with no preview or truck component instantiated.

Verification: all four language/theme combinations rendered without page errors; physical truck placement was identical under RTL and LTR; role orders matched the brief; no running animations or focusable descendants were present. Unit tests check decorative semantics, snapshot updates, delivery cargo order and unique/resolvable SVG references across multiple instances. Full suite: 542 tests in 79 files passed. TypeScript and production build passed, with no budget changes or new scene stylesheet budget warnings. Existing unrelated budget warnings remain.

Phase 2 was completed and paused. The user then requested continuation to phase 3.

## Phase 3 — motion, lights and timer lifecycle

Added the specified 2.4s approach, 1.6s door rotation, 1.5s equipment movement with outgoing/returning staggers, 0.4s stored-cargo fade and 0.8s progress transition. Daylight breathes over 7s using opacity only. Truck suspension starts 2450ms after each scale change and settles over 600ms. Lamps fade static glow layers with opacity, rather than animating shadow or background. Motion styles are split into `scene-motion.scss` so every new scene stylesheet stays below the existing 4kB warning budget.

A scale-only computed value drives an Angular effect: approach enables reverse lamps; arrival disables them and enables brakes at scale 1. Changing doors or equipment does not restart the arrival timer. A new scale cancels the previous arrival/bounce timers, and effect cleanup also cancels both on destruction. The media-query listener is removed through DestroyRef. Reduced motion settles immediately without motion timers, transitions, suspension or breathing, including when the preference changes during approach. This early scene-level support is necessary for this phase; full auth-page mobile layout and wipe remain phase 6.

The dev preview now also offers a distant truck pose to test approach/retreat. It remains disconnected from real auth forms. Browser checks confirmed intermediate approach transforms, reverse/brake switching and suspension, transition durations and stagger delays, compositor-only animated properties, all four language/theme combinations, no focusable scene descendants, no page errors and zero running scene animations under reduced motion. The 320px review harness has no horizontal page overflow; final auth-page mobile composition is still deferred to phase 6.

Verification: 550 tests across 79 files passed, including eight new lifecycle/stagger/reduced-motion cases; TypeScript and production build passed. No new scene stylesheet budget warnings or budget changes. Existing unrelated bundle/style/CommonJS warnings remain. The source design scan reported no findings with regex matching only; this does not substitute for the browser review.

Phase 3 was completed and paused. The user then requested continuation to phase 4.

## Phase 4 — login email, then face

Login now projects AuthScene into AuthShell's showcase. Pages without a scene keep the original courtyard/caption; the registration route was checked in the browser and is not wired yet. Desktop login uses the specified column proportions and places the form at the inline start (right in Arabic). Final auth mobile composition remains phase 6.

The login page maps form valueChanges through toSignal to email, existing email-control validity and boolean password presence only. Focus signals drive approach/door states; an effect tracks three uninterrupted seconds of unloading and cancels its timer on state changes or destruction. The existing camera exposes its read-only active signal: a running camera means arrived, the existing face request means doorsOpen, and only a successful AuthService result means delivered. Camera capture, Firebase/Face++ calls, error translation and validators are unchanged.

Success keeps submissions locked, displays translated delivered feedback and navigates to the existing returnUrl or homeRouteFor destination after 1800ms. Reduced motion navigates without an intentional delay, including if enabled during the success wait. Timer and subscription cleanup runs when leaving the page. AuthService, route definitions and guards were not modified. Code review confirmed guestGuard reads userReady$ once on activation; no reactive redirect bypass was added. Pending/Suspended handling remains with the existing destination-route statusGuard.

Timing decision: brief §7's 1800ms navigation cap takes precedence over §5's conflicting 1900ms departure. Delivered is visible, but the later departure pose cannot be shown on this page under that cap; no 1900ms departure timer or artificial elapsed-time jump is installed.

Verification: 570 tests across 80 files passed (20 new login integration cases), TypeScript and production build passed with existing unrelated warnings and no new scene/login stylesheet budget warnings. Tests use isolated AuthService observables and boolean scene fixtures, without entering credentials or sending external requests. They cover current validators, immediate errors/no profile, returnUrl, all six destination roles, Pending routing ownership, duplicate submission, camera-active/verifying/failure/success states, reduced motion and cleanup during both pending requests and success waiting. Browser checks exercised actual email typing and empty-password focus, all language/theme combinations, face-tab waiting, 320px page overflow, decorative semantics and registration fallback without page errors. The automated browser run entered no password or real sign-in submission.

Manual follow-up (2026-12-10): after the email sign-in handoff, the user confirmed “تم، سجلت دخول واشتغل معي” (signed in successfully). Record real email sign-in as user-confirmed. The handed-off tab was no longer available when the agent resumed, and the browser's tab inventory was empty, so the final destination and animation timing were not independently re-observed. Real face sign-in has not yet been user-confirmed; its integration remains covered by the isolated tests above. Do not claim both real auth methods have been verified end to end.

Design scan: the camera preview's existing conditional Angular [src] binding was flagged as a broken image by the regex scanner. It uses the captured JPEG data URL inside @if(photo(); as p); this is a false positive. The engine cannot extract an ignore value for this rule, so its prescribed value "*" ignore is scoped solely to broken-image in the camera component file (whose only image is this binding). Other rules/files remain active; camera behavior was not changed to appease the scanner.

Stopped before phase 5 (registration). No new dependencies, commit or push.

## Visual revision — realistic materials

After confirming email sign-in, the user requested a more realistic scene because the initial SVG version looked like a game. This visual revision replaces the illustrative equipment, background, truck chassis and interior with three local photographic-style generated WebP assets. The existing state mapping, auth wiring, timer lifecycle, translations and accessible/decorative semantics remain in place. No auth form, AuthService, guard, returnUrl or navigation timing changes were made in this revision.

Real door planes remain independent and rotate on the existing hinges. Metal hardware, locking rods and rivets provide detail on the movable leaves. Photo-coordinate alignment maps the cargo opening to the door planes; an explicit interior stacking context keeps stored equipment behind closed doors. Equipment dimensions belong to the object rather than its cargo-order slot, avoiding the previously oversized speaker or tiny table when a role changes. The photographic truck replaces procedural tyres, bumper, roof and flat interior surfaces; their obsolete markup/styles were removed.

The latest realism request revises the original prototype's visual geometry: body proportions and cargo/floor alignment now match the photographic frame; suspension amplitude is reduced from +.35/-.1em to +.09/-.02em while retaining the 2450ms/600ms timing. Hidden cargo scales to .76 rather than .3 and fades over .35s to reduce the miniature/ghost effect. Approach, door and equipment transform durations, stagger timings, progress updates and state semantics remain intact. Lamp effects fade over the real lens positions without neon halos; ambient light modulation is restrained. All animated properties remain transform/opacity, and reduced motion still settles immediately.

The 320px scene uses proportional units below the old 9px floor to keep the photographic vehicle in frame; the decorative status is hidden when the scene container is narrow. This does not implement the remaining auth-page mobile/wipe work from phase 6.

Assets and exact generation prompts: `public/images/auth-scene/README.md` and `generation-prompts.json`. Synthetic images are illustrative, not evidence of actual Rattiva property or inventory. Three optimized local images total about 699kB, with shared equipment atlas references cached by the browser. No new runtime library or external asset request is introduced.

Browser confirmation covered closed doors, unloaded cargo, dark-theme stored cargo, the actual Arabic login page with email/empty-password focus, local image decoding, 320px overflow and reduced motion. Interior/door stacking was explicitly checked; there were no page errors. A new regression test verifies each equipment item's width remains constant across all four role orders. Final validation: 571 tests across 80 files passed, TypeScript passed, and production build passed with existing unrelated warnings and no new scene stylesheet budget warnings. Source design scan reported no findings with regex-only matching; no additional ignores were added. Registration is still not wired and no commit/push has been made.

## Perspective correction — waiting truck and yard scale

The user identified that the waiting truck looked miniature in the foreground. A shared portrait world now owns both the yard photograph and scene units, preserving their relative coordinates across different panel aspect ratios. Semantic scene progress is projected onto a visual scale of .56–1 and a deeper waiting position calibrated to the loading bay; approach therefore changes size and ground position together. Truck scaling is anchored at the actual tyre contact line (11em below the cargo box), with a small ground contact shadow.

Shallow panels reframe this same world vertically with the existing 2.4s easing so the truck roof stays visible throughout the approach. Reduced motion disables that transition too. The decorative status remains outside the moving world, fixed to the panel corner; it was explicitly checked in waiting/arrived/unloaded states. No state reducer, form/auth behavior, navigation timing, asset, dependency or role order changed.

Browser checks confirmed photo-relative tyre positions and vehicle widths match between desktop and 320px, waiting tyres sit at the bay instead of the foreground, complete vehicle bounds remain within the tested panels, and the Arabic login waiting state fits without clipping. Targeted auth scene/state/login suite: 88 tests passed; TypeScript passed. Build completed with the existing unrelated warnings. No new design ignores, commit or push.

## Motion framing — responsive camera tracking

The user requested better image dimensions during movement. `scene-framing.ts` now fits the photographic camera and vehicle to the actual scene viewport, with a wider waiting composition and a restrained 4.5% camera push-in. It calculates roof/tyre/side clearance, keeps the background covering the panel and limits the near vehicle scale on shallow/wide frames. The world and vehicle still transition together over the existing 2.4s easing; door and equipment timing remain unchanged. Status feedback stays outside the camera layer.

A ResizeObserver measures the scene, with a window-resize fallback. Reframing on resize is immediate; form-driven camera movement animates only after dimensions are measured. Observer, fallback listener and queued animation frame are all cleaned up on component destruction. Reduced motion disables both camera and vehicle spatial transitions. No auth logic, state reducer, role order, assets, dependencies or navigation timing changed.

Verification: pure fitting checks cover seven panel sizes and seven approach positions per size, background coverage and a bounded camera push-in. A lifecycle test checks viewport-observer/frame cleanup. Browser sampling checked 25 live animation points on desktop, wide and 320px layouts, interruption/reversal, resize during approach and reduced motion, with no crop, uncovered background or page errors in those checks. The complete suite passed 581 tests across 81 files; TypeScript and production build passed, with existing unrelated build warnings and no new scene stylesheet budget warning. No new design ignores were added. A local WebM preview records approach, unloading and retreat. Registration remains deferred; no commit/push.

## Cargo presentation — staged handoff and grounded groups

The user requested better equipment presentation. Cargo now occupies a viewport-fitted foreground layer, independently of camera framing, with two groups at different ground depths and a clear middle lane. In the customer composition, the chair sits behind the table to the left and the light behind the PA speaker to the right. Pair overlap is intentional physical staging; role cargo ordering is unchanged. Feet stay clear of the panel edge and decorative status. Contact shadows remain at the destination ground positions and fade in as pieces settle.

`scene-cargo.ts` computes responsive dimensions, group depths and source positions from the projected truck opening. Each cutout uses separate horizontal travel and vertical descent/scale layers, with a matched fade handoff to/from the stored inventory. Native CSS transitions remain interruptible when loading direction reverses. Foreground position/size changes on resize are immediate, rather than delayed by inherited transition properties. No new animation loop or timers were introduced.

During approach, visual cargo stays inside until the existing reverse/arrival phase ends. This does not change SceneState, form validation, authentication or navigation timing; it only schedules decorative handoff. Reduced motion shows the final cargo pose immediately. Existing outgoing/returning stagger intervals and role-specific order remain intact.

Verification: layout tests cover all four roles at four sizes, including central separation, ground depth and panel margins; a component test verifies cargo stays stored until arrival while the input still reports its original unloaded count. Browser checks covered all roles at desktop and 320px, no edge crop or status overlap, reduced motion, actual approach gating and interruption/reversal. Animated properties remained transform/opacity and no page errors were captured. The full suite passed 586 tests across 82 files, TypeScript and production build passed with existing unrelated warnings and no new scene stylesheet budget warning. No new design ignores, dependencies, assets, commit or push. A local WebM records the revised handoff in both directions. Registration remains deferred.

## User-requested auth cleanup

The user subsequently requested removal of the decorative truck status chip and the auth shell's Account privacy/Copyright controls. Removed their markup, unused status-progress calculation, dialog markup and related styles. The desktop shell now has two grid rows and 12px bottom padding instead of a reserved footer row. Existing SceneState step values and translations remain for form feedback and state mapping. This request supersedes the prototype's visible scene-status requirement; do not restore it during later phases. Browser checks confirmed removal on login/register and no horizontal overflow at 320px; the 103 targeted auth tests and TypeScript passed. No auth behavior changed.

The user also requested joining the form and animation without separators. The shared auth spread now uses zero gap, one outer border/radius and clipped outer corners; the form and showcase have no individual border or radius. The form uses the shared spread surface. Verified zero inter-panel gap on login/register in RTL/dark and LTR/light, with a gap-free vertical layout and no horizontal overflow at 320px. All 20 login integration tests passed. This changes layout only; registration scene wiring remains deferred.

The subsequent full-page request supersedes the outer-card treatment: auth pages now have no outer padding, maximum-width cap, border or corner radius. On desktop, the joined panes span the viewport width and fill its height below the retained masthead. Header controls keep their own readable inset; form content keeps a comfortable line/input width inside the full-size pane. On mobile the joined sections fill the width and scroll vertically so fields remain usable. Browser verification covered login/register at 1920×1080, 1440×900 and 320×740, RTL/LTR and both themes, with no horizontal overflow or page errors. The 20 login integration tests passed.

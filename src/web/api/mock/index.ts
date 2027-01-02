/**
 * What an extension's own mock may use from the open app's mock, imported as
 * "elegantsupport/web/mock". The extension's mock answers through respond()
 * like this one, so its calls wait like network requests and fail on ?fail=,
 * and it reads and changes the same in-memory data.
 */

export { respond } from "./simulate";
export { store, newId, notFound, findRole, type MockStore } from "./store";
export { registerMockTrashKind, type MockTrashKind } from "./trash";
export { checkNameIsFree } from "./names";
export { startsAsNewWorkspace } from "./new-workspace";
export { setHelpCentreHost } from "./help-centre";
export { readStartingIdentity } from "./starting-identity";
export { scoresSince } from "./satisfaction";
export { liveWidgetSite } from "./widget";

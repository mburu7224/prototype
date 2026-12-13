import { makeId, localDateTimeValue, readMembers } from "./storage.js";
import { addGuestToSession, getCurrentAttendanceSession } from "./attendance.js";

const byId = (id) => document.getElementById(id);

function setMessage(message, isError = false) {
  const target = byId("attendanceGuestSessionNotice");
  if (!target) return;
  target.textContent = message;
  target.classList.toggle("error", isError);
}

function resetGuestForm() {
  const form = byId("attendanceGuestForm");
  form?.reset();
  const session = getCurrentAttendanceSession();
  const now = new Date();
  const id = makeId("guest");
  if (byId("attendanceGuestId")) byId("attendanceGuestId").value = id;
  if (byId("attendanceGuestRegisteredAt")) byId("attendanceGuestRegisteredAt").value = localDateTimeValue(now);
  if (byId("attendanceGuestRegisteredBy")) byId("attendanceGuestRegisteredBy").value = "Local development";
  if (byId("attendanceGuestRegisteredByUid")) byId("attendanceGuestRegisteredByUid").value = "";
  if (byId("attendanceGuestSessionId")) byId("attendanceGuestSessionId").value = session?.sessionId || "";
  if (byId("attendanceGuestDateOfVisit")) byId("attendanceGuestDateOfVisit").value = session?.date || "";
  if (byId("attendanceGuestVisitingCongregation")) byId("attendanceGuestVisitingCongregation").value = session?.congregation || "Unassigned local records";
  if (byId("attendanceGuestVisitingCongregationId")) byId("attendanceGuestVisitingCongregationId").value = "";
  if (byId("attendanceGuestHomeCongregation")) byId("attendanceGuestHomeCongregation").value = "Not identified";
  if (byId("attendanceGuestStatus")) byId("attendanceGuestStatus").value = "Present";
  if (byId("attendanceGuestMatchResult")) byId("attendanceGuestMatchResult").value = "Not matched";
  const sessionNotice = byId("attendanceGuestSessionNotice");
  if (sessionNotice) {
    sessionNotice.textContent = session
      ? `Local session ${session.sessionId} · ${session.date}. This record stays in this browser.`
      : "Open a Shabbat session before saving a guest.";
    sessionNotice.classList.remove("error");
  }
  const save = byId("attendanceGuestSaveButton");
  if (save) save.disabled = !session || session.status === "Submitted";
}

function findMemberByPhone(phone) {
  const normalized = String(phone || "").replace(/\D/g, "");
  if (!normalized) return null;
  return readMembers().find((member) => String(member.phone || "").replace(/\D/g, "") === normalized) || null;
}

function openGuestDialog() {
  const dialog = byId("attendanceGuestDialog");
  if (!dialog) return;
  resetGuestForm();
  if (dialog.open) return;
  dialog.showModal();
  byId("attendanceGuestName")?.focus();
}

export function initializeGuests() {
  byId("addAttendanceGuestButton")?.addEventListener("click", openGuestDialog);
  byId("cancelAttendanceGuestButton")?.addEventListener("click", () => byId("attendanceGuestDialog")?.close());
  byId("attendanceGuestRegisteredMember")?.addEventListener("change", (event) => {
    byId("attendanceGuestCongregationNameField")?.classList.toggle("hidden", event.target.value !== "yes");
  });
  byId("attendanceGuestPhone")?.addEventListener("change", (event) => {
    const member = findMemberByPhone(event.target.value);
    const matchMessage = byId("attendanceGuestMemberMatch");
    const matchedHome = byId("attendanceGuestHomeCongregation");
    const matchResult = byId("attendanceGuestMatchResult");
    if (member) {
      if (matchedHome) matchedHome.value = member.currentCongregation || "Member record found; home congregation not entered";
      if (matchResult) matchResult.value = `Local match: ${member.recordId || member.membershipId || "record"}`;
      if (matchMessage) matchMessage.textContent = "A phone match was found in the local member list. Verify identity before relying on it.";
    } else {
      if (matchedHome) matchedHome.value = "Not identified";
      if (matchResult) matchResult.value = "Not matched";
      if (matchMessage) matchMessage.textContent = "No exact phone match was found in the browser-local member list.";
    }
  });
  byId("attendanceGuestForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const nameInput = byId("attendanceGuestName");
    const phoneInput = byId("attendanceGuestPhone");
    const fullName = String(nameInput?.value || "").trim();
    const phone = String(phoneInput?.value || "").trim();
    const phoneDigits = phone.replace(/\D/g, "");
    if (!fullName) {
      setMessage("Enter the guest's full name.", true);
      nameInput?.focus();
      return;
    }
    if (phoneDigits.length < 7) {
      setMessage("Enter a contact number with at least seven digits.", true);
      phoneInput?.focus();
      return;
    }
    const session = getCurrentAttendanceSession();
    if (!session || session.status === "Submitted") {
      setMessage("An open or completed session is required before a guest can be added.", true);
      return;
    }
    const memberMatch = findMemberByPhone(phone);
    const firstTime = byId("attendanceGuestFirstTime")?.value === "yes";
    try {
      addGuestToSession({
        guestId: byId("attendanceGuestId")?.value || makeId("guest"),
        sessionId: session.sessionId,
        fullName,
        phone,
        alternativePhone: String(byId("attendanceGuestAlternativePhone")?.value || "").trim(),
        gender: byId("attendanceGuestGender")?.value || "",
        homeCongregation: memberMatch?.currentCongregation || "",
        firstTimeVisiting: firstTime,
        registeredMemberOfOtherCongregation: byId("attendanceGuestRegisteredMember")?.value || "not-sure",
        congregationName: String(byId("attendanceGuestCongregationName")?.value || "").trim(),
        invitedBy: String(byId("attendanceGuestInvitedBy")?.value || "").trim(),
        dateOfVisit: session.date,
        visitingCongregation: session.congregation || "",
        remarks: String(byId("attendanceGuestRemarks")?.value || "").trim(),
        registeredAt: new Date().toISOString(),
        registeredBy: "Local development",
        registeredByUid: null,
        status: byId("attendanceGuestStatus")?.value || "Present",
        memberMatchResult: memberMatch ? "Possible local member match; identity unverified" : "No local member match"
      });
      byId("attendanceGuestDialog")?.close();
    } catch (error) {
      console.error("Could not save local guest:", error);
      setMessage(error.message || "Guest could not be saved.", true);
    }
  });
}

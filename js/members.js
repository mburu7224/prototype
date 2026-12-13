import { makeId, localDateTimeValue, todayValue, formatDate, readMembers, saveMembers, text } from "./storage.js";

const byId = (id) => document.getElementById(id);

function setMessage(message, isError = false) {
  const messageElement = byId("memberRegistrationFormMessage");
  if (!messageElement) return;
  messageElement.textContent = message;
  messageElement.classList.toggle("error", isError);
}

function setCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value || "—";
  row.append(cell);
}

function memberName(member) {
  return member.fullName || member.name || "Unnamed member";
}

function memberId(member) {
  return member.membershipId || member.memberId || member.recordId || "—";
}

function memberStatus(member) {
  return member.membershipStatus || member.status || "Unspecified";
}

export function getMembers() {
  return readMembers();
}

export function renderMembers() {
  const members = readMembers();
  const body = byId("localTestMemberRows");
  if (body) {
    body.replaceChildren();
    for (const member of members) {
      const row = document.createElement("tr");
      const photoCell = document.createElement("td");
      if (member.photograph) {
        const photo = document.createElement("img");
        photo.src = member.photograph;
        photo.alt = `Photograph of ${memberName(member)}`;
        photo.className = "chairman-member-photo";
        photoCell.append(photo);
      } else {
        photoCell.textContent = "—";
      }
      row.append(photoCell);
      setCell(row, memberId(member));
      setCell(row, memberName(member));
      setCell(row, member.gender);
      setCell(row, member.phone);
      setCell(row, member.alternativePhone);
      setCell(row, member.email);
      setCell(row, memberStatus(member));
      setCell(row, member.occupation);
      setCell(row, member.previousCongregation);
      setCell(row, member.currentCongregation);
      setCell(row, formatDate(member.dateJoined));
      body.append(row);
    }
    if (members.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 12;
      cell.textContent = "No local member records have been entered.";
      row.append(cell);
      body.append(row);
    }
  }

  const panel = byId("localTestMembersPanel");
  panel?.classList.remove("hidden");
  byId("mainMembersUnavailableTitle")?.classList.add("hidden");
  byId("mainMembersUnavailableMessage")?.classList.add("hidden");
  text(byId("localTestMemberCount"), `${members.length} local record${members.length === 1 ? "" : "s"}`);

  const sorted = [...members].sort((a, b) => String(b.registeredAt || b.dateJoined || "").localeCompare(String(a.registeredAt || a.dateJoined || "")));
  const recentRows = byId("chairmanRecentMemberRows");
  if (recentRows) {
    recentRows.replaceChildren();
    for (const [index, member] of sorted.slice(0, 5).entries()) {
      const row = document.createElement("tr");
      setCell(row, String(index + 1));
      setCell(row, memberName(member));
      setCell(row, memberId(member));
      setCell(row, formatDate(member.dateJoined));
      setCell(row, memberStatus(member));
      recentRows.append(row);
    }
    if (sorted.length === 0) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "No local member records have been entered.";
      row.append(cell);
      recentRows.append(row);
    }
  }

  const active = members.filter((member) => memberStatus(member).toLowerCase() === "active").length;
  const inactive = members.filter((member) => memberStatus(member).toLowerCase() === "inactive").length;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const recent = members.filter((member) => {
    const time = new Date(member.registeredAt || member.dateJoined || "").getTime();
    return Number.isFinite(time) && time >= cutoff;
  }).length;
  text(byId("chairmanTotalMembersValue"), members.length);
  text(byId("chairmanActiveMembersValue"), active);
  text(byId("chairmanInactiveMembersValue"), inactive);
  text(byId("chairmanNewRegistrationsValue"), recent);
  text(byId("chairmanTotalMembersNote"), "Browser-local records only");
  text(byId("chairmanActiveMembersNote"), "Marked Active in local records");
  text(byId("chairmanInactiveMembersNote"), "Marked Inactive in local records");
  text(byId("chairmanNewRegistrationsNote"), "Entered in the last 30 days");
  byId("chairmanTestStatsNotice")?.classList.remove("hidden");

  const congregationNames = [...new Set(members.map((member) => member.currentCongregation).filter(Boolean))];
  text(byId("chairmanCongregationName"), congregationNames.length === 1 ? congregationNames[0] : congregationNames.length > 1 ? "Multiple user-entered congregations" : "Not assigned in local development");
  text(byId("chairmanConnectionStatus"), "Local browser storage · not connected to Firebase");
  return members;
}

function setDraftMetadata() {
  const date = new Date();
  const unique = makeId("LOCAL").slice(-8).toUpperCase();
  if (byId("memberMembershipId")) byId("memberMembershipId").value = `LOCAL-${unique}`;
  if (byId("memberRecordId")) byId("memberRecordId").value = makeId("member");
  if (byId("memberDateJoined")) byId("memberDateJoined").value = todayValue();
  if (byId("memberRegistrationDateTime")) byId("memberRegistrationDateTime").value = localDateTimeValue(date);
  if (byId("memberRegisteredBy")) byId("memberRegisteredBy").value = "Local browser entry";
  if (byId("memberGovernorAreaId")) byId("memberGovernorAreaId").value = "";
  if (byId("memberCongregationId")) byId("memberCongregationId").value = "";
}

function readForm(form) {
  const data = new FormData(form);
  const value = (name) => String(data.get(name) || "").trim();
  return {
    fullName: value("fullName"),
    gender: value("gender"),
    phone: value("phone"),
    alternativePhone: value("alternativePhone"),
    email: value("email"),
    membershipId: value("membershipId"),
    dateJoined: value("dateJoined"),
    membershipStatus: value("membershipStatus"),
    occupation: value("occupation"),
    previousCongregation: value("previousCongregation"),
    currentCongregation: value("currentCongregation")
  };
}

export function initializeMembers(onChange) {
  const form = byId("youthMemberRegistrationForm");
  const saveButton = byId("validateMemberRegistrationButton");
  let photographDataUrl = "";
  const congregationInput = byId("memberCurrentCongregation");
  if (congregationInput) congregationInput.readOnly = false;
  const congregationNote = congregationInput?.parentElement?.querySelector("small");
  if (congregationNote) congregationNote.textContent = "User-entered for local testing; no congregation assignment is verified.";

  setDraftMetadata();
  renderMembers();

  byId("memberPhotograph")?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    const preview = byId("memberPhotographPreview");
    photographDataUrl = "";
    if (saveButton) saveButton.disabled = false;
    if (!preview) return;
    if (!file) {
      preview.removeAttribute("src");
      preview.classList.add("hidden");
      return;
    }
    if (!file.type.startsWith("image/")) {
      setMessage("Choose an image file for the local-only preview.", true);
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMessage("Choose a photograph smaller than 2 MB for browser-local storage.", true);
      event.target.value = "";
      return;
    }
    const previousUrl = preview.dataset.objectUrl;
    if (previousUrl) URL.revokeObjectURL(previousUrl);
    const objectUrl = URL.createObjectURL(file);
    preview.dataset.objectUrl = objectUrl;
    preview.src = objectUrl;
    preview.classList.remove("hidden");
    const reader = new FileReader();
    if (saveButton) saveButton.disabled = true;
    reader.addEventListener("load", () => {
      photographDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (saveButton) saveButton.disabled = false;
    });
    reader.addEventListener("error", () => {
      photographDataUrl = "";
      if (saveButton) saveButton.disabled = false;
      setMessage("The photograph could not be read. Try another image.", true);
    });
    reader.readAsDataURL(file);
  });

  saveButton?.addEventListener("click", () => {
    if (!form) return;
    if (!form.reportValidity()) return;
    const data = readForm(form);
    if (!data.currentCongregation) {
      setMessage("Enter the congregation name for this local record. This does not verify an assignment.", true);
      byId("memberCurrentCongregation")?.focus();
      return;
    }
    try {
      const members = readMembers();
      const duplicate = members.some((member) =>
        memberName(member).trim().toLowerCase() === data.fullName.toLowerCase() &&
        String(member.phone || "").replace(/\D/g, "") === data.phone.replace(/\D/g, "")
      );
      if (duplicate) {
        setMessage("A local record with the same name and phone number already exists.", true);
        return;
      }
      const recordId = byId("memberRecordId")?.value || makeId("member");
      const registeredAt = byId("memberRegistrationDateTime")?.value || localDateTimeValue();
      members.push({
        ...data,
        recordId,
        registeredAt,
        registeredBy: "Local browser entry",
        registeredByUid: null,
        governorAreaId: null,
        congregationId: null,
        photograph: photographDataUrl || null
      });
      saveMembers(members);
      renderMembers();
      form.reset();
      photographDataUrl = "";
      setDraftMetadata();
      const preview = byId("memberPhotographPreview");
      if (preview?.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
      if (preview) {
        delete preview.dataset.objectUrl;
        preview.removeAttribute("src");
        preview.classList.add("hidden");
      }
      setMessage("Member saved in this browser only. The record is not verified, encrypted, backed up, or sent to Firebase.");
      onChange?.();
    } catch (error) {
      console.error("Could not save local member:", error);
      setMessage(error.message || "Member could not be saved.", true);
    }
  });

  byId("clearLocalTestMembersButton")?.addEventListener("click", () => {
    if (!window.confirm("Remove only the local member records saved in this browser? This cannot be undone.")) return;
    try {
      saveMembers([]);
      renderMembers();
      setMessage("Local member records were removed by request.");
      onChange?.();
    } catch (error) {
      console.error("Could not clear local member records:", error);
      byId("localTestMembersStatus")?.replaceChildren(document.createTextNode(error.message));
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== "churchSystemLocalTestMembers.v1") return;
    renderMembers();
    onChange?.();
  });

  return { render: renderMembers, getMembers: readMembers };
}

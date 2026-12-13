import { initializeMembers } from "./members.js";
import { initializeAttendance, syncNewMembersToOpenSession } from "./attendance.js";
import { initializeGuests } from "./guests.js";
import { initializeReports, refreshReports } from "./reports.js";
import { initializeLeadership, renderLeadership } from "./leadership.js";

export function initializeChairmanDashboard() {
  let attendance;
  const reportRefreshError = (context, error) => {
    console.error(context, error);
    const notice = document.getElementById("accessMessage");
    if (notice) {
      notice.textContent = `Local records were preserved, but a dashboard view could not refresh: ${error.message || "Unknown error"}`;
      notice.classList.add("error");
    }
  };
  const refreshRelatedViews = () => {
    try {
      refreshReports();
      renderLeadership();
    } catch (error) {
      reportRefreshError("Related local views could not refresh:", error);
    }
  };
  const members = initializeMembers(() => {
    try {
      syncNewMembersToOpenSession();
      attendance?.render();
    } catch (error) {
      reportRefreshError("New local member was saved, but attendance did not refresh:", error);
    }
    refreshRelatedViews();
  });
  attendance = initializeAttendance(members.getMembers, refreshRelatedViews);
  initializeGuests();
  initializeReports();
  initializeLeadership();
  return { members, attendance };
}

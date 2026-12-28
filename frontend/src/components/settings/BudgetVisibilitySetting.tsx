import { useState } from "react";
import toast from "react-hot-toast";
import { useQueryClient } from "@tanstack/react-query";
import userService from "../../services/user.service";
import { useUpdateUser } from "../../store/authStore";
import { useShowBudget } from "../../hooks/useShowBudget";
import Switch from "../ui/Switch";
import SettingsPanel from "./SettingsPanel";

/**
 * Whether this user sees costs: the budget, expenses and the amounts on bookings. Saved as soon as it is switched and written to the
 * session, so trips follow at once. Display only: no budget or expense is changed.
 */
export default function BudgetVisibilitySetting() {
  const showBudget = useShowBudget();
  const updateUser = useUpdateUser();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const change = async (next: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      await userService.updateSettings({ showBudget: next });
      updateUser({ showBudget: next });
      // The server leaves cost warnings out of a trip's checks for a user who hides costs.
      void queryClient.invalidateQueries({ queryKey: ["tripValidation"] });
      void queryClient.invalidateQueries({ queryKey: ["trip-validation-status"] });
      toast.success(next ? "Costs shown" : "Costs hidden");
    } catch {
      toast.error("Couldn't save the costs setting. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPanel
      split
      title="Costs and budget"
      description="Only changes what you see. Nothing is deleted, and people you share trips with still see costs."
    >
      <div className="lg:-my-3">
        <Switch
          checked={showBudget}
          onChange={(next) => void change(next)}
          disabled={saving}
          label="Show costs and budget"
          description="The Budget tab, expenses, and what bookings cost"
        />
      </div>
    </SettingsPanel>
  );
}

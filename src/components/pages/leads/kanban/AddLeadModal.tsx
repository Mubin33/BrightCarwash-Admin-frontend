"use client";

import { Button } from "@/components/ui/Button";
import { FilterDropdown } from "@/components/ui/FilterDropdown";
import { Modal } from "@/components/ui/Modal";
import type { StageOption } from "@/components/ui/StageDropdown";
import { useLeadsData } from "@/hooks/useLeadsData";
import { LEAD_PHONE_HINT, toLeadPhoneFormat } from "@/lib/inputFormatters";
import { mapStagesToOptions, resolveDefaultStage } from "@/lib/stage-utils";
import { useCreateLeadMutation, useLazyGetLeadsQuery } from "@/services/leads.api";
import { getStages } from "@/services/stage.service";
import type { LeadDepositStatus } from "@/types/leads";
import { useState, useMemo } from "react";
import { toast } from "react-toastify";
import { CreateStageModal } from "../CreateStageModal";

interface AddLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  stage?: string;
  setStages: (stages: StageOption[]) => void;
  stageId?: string;
  borderColor?: string;
  onLeadCreated?: (leadId: string) => void;
  stages?: StageOption[];
  title?: string;
}

// These come from the backend, but we define them here for the dropdown
// Make sure these match the backend's priority values
const PRIORITY_OPTIONS = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent" },
];

export function AddLeadModal({
  isOpen,
  onClose,
  stage = "Select Stage",
  stageId = "",
  borderColor = "#0098E8",
  onLeadCreated,
  stages = [],
  setStages,
  title,
}: AddLeadModalProps) {
  const [createLead, { isLoading }] = useCreateLeadMutation();

  // Duplicates are looked up on the server by email, so a lead beyond the first 100 is still found (A-34).
  const [findLeads] = useLazyGetLeadsQuery();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [source, setSource] = useState("");
  const [deposit, setDeposit] = useState<number>(0);
  void deposit;
  const [depositStatus, setDepositStatus] = useState<LeadDepositStatus>("NONE");
  const [priority, setPriority] = useState<string>("MEDIUM");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);

  const defaultResolved = resolveDefaultStage(stages, stageId, stage);
  const currentStageId = selectedStageId ?? defaultResolved.stageId;

  const stageOptions = useMemo(
    () =>
      stages.map((s) => ({
        value: s.stageId,
        label: s.label,
      })),
    [stages],
  );

  const currentStageLabel = useMemo(() => {
    if (selectedStageId) {
      const match = stageOptions.find((o) => o.value === selectedStageId);
      if (match) return match.label;
    }
    return defaultResolved.stageLabel;
  }, [selectedStageId, stageOptions, defaultResolved.stageLabel]);

  const handleStageChange = (selectedValue: string) => {
    setSelectedStageId(selectedValue);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !name ||
      !phone ||
      !email ||
      !service ||
      !vehicle ||
      !source ||
      !currentStageLabel ||
      currentStageLabel === "Select Stage"
    ) {
      toast.warning("Please fill all required fields and select a stage");
      return;
    }

    let existingLead;
    try {
      const found = await findLeads({ page: 1, limit: 100, search: email.trim() }).unwrap();
      existingLead = found.data.find(
        (l) => l.email.toLowerCase() === email.trim().toLowerCase(),
      );
    } catch {
      toast.error("Could not check for an existing lead. Please try again.");
      return;
    }

    if (existingLead) {
      toast.info(
        `Lead "${existingLead.name}" already exists. Adding to group.`,
      );
      onLeadCreated?.(existingLead.id);
      onClose();
      return;
    }

    // US (+1) by default; an explicit +country code is kept and validated (A-25).
    const formattedPhone = toLeadPhoneFormat(phone);
    if (!formattedPhone) {
      toast.warning(LEAD_PHONE_HINT);
      return;
    }

    try {
      const result = await createLead({
        name,
        email,
        phone: formattedPhone,
        service,
        vehicle,
        source,
        priority: priority as "LOW" | "MEDIUM" | "HIGH" | "URGENT",
        deposit_status: depositStatus,
        stage_name: currentStageLabel,
        stage: currentStageLabel.toLowerCase().replace(/\s+/g, "_"),
      }).unwrap();

      toast.success(`${name} added`);
      setName("");
      setPhone("");
      setEmail("");
      setService("");
      setVehicle("");
      setSource("");
      setDeposit(0);
      setDepositStatus("NONE");
      setPriority("MEDIUM");
      setSelectedStageId(null);
      onClose();
      onLeadCreated?.(result.id);
    } catch (err) {
      const error = err as { data?: { message?: string }; message?: string };
      const message =
        error?.data?.message || error?.message || "Failed to add lead";
      toast.error(message);
    }
  };

  // Add new Stages
  const { refreshStages } = useLeadsData();

  const handleCreated = async () => {
    setCreateModalOpen(false);
    refreshStages();
    // getStages().then((s) => setStages(mapStagesToOptions(s)));

    getStages().then((s) => {
      const options = mapStagesToOptions(s);
      setStages(options);
      const lastStage = options[options.length - 1];
      if (lastStage) {
        setSelectedStageId(lastStage.stageId);
      }
    });
  };

  const modalTitle = (
    <div className="flex items-center gap-2">
      <span
        className="w-3 h-3 rounded-full shrink-0"
        style={{ backgroundColor: borderColor }}
      />
      <span>{title || "Add New Lead"}</span>
    </div>
  );

  const inputClass =
    "w-full px-4 py-2.5 text-sm font-inter border border-[#DFE1E7] rounded-lg bg-white text-[#1B1B1B] placeholder-[#777980] outline-none focus:border-[#0098E8] focus:ring-2 focus:ring-[#0098E8]/10 transition-all";

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={modalTitle} size="lg">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <label
              htmlFor="name"
              className="block text-sm font-medium text-[#1B1B1B] mb-1.5"
            >
              Name *
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Full name"
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="phone"
                className="block text-sm font-medium text-[#1B1B1B] mb-1.5"
              >
                Phone *
              </label>
              <input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                placeholder="(312) 555-0100"
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-[#1B1B1B] mb-1.5"
              >
                Email *
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="email@example.com"
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="service"
                className="block text-sm font-medium text-[#1B1B1B] mb-1.5"
              >
                Service *
              </label>
              <input
                id="service"
                type="text"
                value={service}
                onChange={(e) => setService(e.target.value)}
                required
                placeholder="Service type"
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="vehicle"
                className="block text-sm font-medium text-[#1B1B1B] mb-1.5"
              >
                Vehicle *
              </label>
              <input
                id="vehicle"
                type="text"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                required
                placeholder="Vehicle model"
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-sm font-medium text-[#1B1B1B] mb-1.5">
                Source *
              </label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                required
                placeholder="Website etc."
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1B1B1B] mb-1.5">
                Priority
              </label>
              <FilterDropdown
                label="Medium"
                options={PRIORITY_OPTIONS}
                value={priority}
                onChange={(val: string) => setPriority(val)}
                fullWidth
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1B1B1B] mb-1.5">
                Deposit
              </label>
              <FilterDropdown
                label="Select Deposit"
                options={[
                  { value: "PAID", label: "Paid" },
                  { value: "PENDING", label: "Pending" },
                  { value: "REFUNDED", label: "Refunded" },
                  { value: "NONE", label: "None" },
                ]}
                value={depositStatus}
                onChange={(val: string) =>
                  setDepositStatus(val as LeadDepositStatus)
                }
                fullWidth
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#1B1B1B] mb-1.5">
                Stage
              </label>

              <FilterDropdown
                label={currentStageLabel || (stages.length === 0 ? "Loading stages..." : "Select Stage")}
                options={[
                  ...stageOptions,
                  {
                    value: "__create_new_stage__",
                    label: "Create Stage",
                  },
                ]}
                value={currentStageId}
                onChange={(val: string) => {
                  if (val === "__create_new_stage__") {
                    setCreateModalOpen(true);
                    return;
                  }

                  handleStageChange(val);
                }}
                fullWidth
                scrollable
              />
            </div>
          </div>
          <div className="flex gap-3 justify-end mt-2 pt-4 border-t border-[#E8E8E9]">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="px-6"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={isLoading}
              loadingText="Adding…"
              disabled={isLoading || (stages.length === 0 && !stageId)}
              className="px-6 text-white shadow-lg"
              style={{ backgroundColor: borderColor }}
            >
              Add Lead
            </Button>
          </div>
        </form>
      </Modal>

      <CreateStageModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={handleCreated}
      />
    </>
  );
}

import React, { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Mapping {
  module: "AR" | "AP";
  gain_account_id: number;
  loss_account_id: number;
}

interface COA {
  id: number;
  code: string;
  name: string;
}

const FXMapping: React.FC = () => {
  const [coaList, setCoaList] = useState<COA[]>([]);
  const [mapping, setMapping] = useState<Record<string, Mapping>>({
    AR: { module: "AR", gain_account_id: 0, loss_account_id: 0 },
    AP: { module: "AP", gain_account_id: 0, loss_account_id: 0 },
  });
  const [loading, setLoading] = useState(false);

  const companyKey = 1; // TODO: dynamic later

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem("access_token");

      // ✅ FIXED API URL
      const coaRes = await fetch("/api/v1/accounting/chart-of-accounts", {
        headers: { Authorization: `Bearer ${token}` },
      });

      const coaData = await coaRes.json();

      console.log("COA RESPONSE:", coaData);

      // ✅ FIXED parsing
      const coaArray = Array.isArray(coaData)
        ? coaData
        : coaData?.data || [];

      setCoaList(coaArray);

      // ✅ Load mappings
      const [arRes, apRes] = await Promise.all([
        fetch(`/api/v1/fx/mapping?company_key=${companyKey}&module=AR`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`/api/v1/fx/mapping?company_key=${companyKey}&module=AP`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const ar = await arRes.json();
      const ap = await apRes.json();

      setMapping({
        AR: ar || { module: "AR", gain_account_id: 0, loss_account_id: 0 },
        AP: ap || { module: "AP", gain_account_id: 0, loss_account_id: 0 },
      });

    } catch (err) {
      console.error("FX Mapping Load Error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (
    module: "AR" | "AP",
    field: "gain_account_id" | "loss_account_id",
    value: number
  ) => {
    setMapping((prev) => ({
      ...prev,
      [module]: {
        ...prev[module],
        [field]: value,
      },
    }));
  };

  const saveMapping = async (module: "AR" | "AP") => {
    try {
      const token = localStorage.getItem("access_token");

      await fetch("/api/v1/fx/mapping", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          company_key: companyKey,
          module,
          gain_account_id: mapping[module]?.gain_account_id,
          loss_account_id: mapping[module]?.loss_account_id,
        }),
      });

      alert(`${module} mapping saved`);
    } catch (err) {
      console.error("Save error:", err);
      alert("Failed to save mapping");
    }
  };

  const renderRow = (module: "AR" | "AP") => (
    <div className="grid grid-cols-4 gap-4 items-center border p-4 rounded-lg">
      <div className="font-semibold">{module}</div>

      {/* Gain */}
      <select
        value={mapping[module]?.gain_account_id || ""}
        onChange={(e) =>
          handleChange(module, "gain_account_id", Number(e.target.value))
        }
        className="border px-3 py-2 rounded"
      >
        <option value="">Select Gain Account</option>
        {Array.isArray(coaList) &&
          coaList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
      </select>

      {/* Loss */}
      <select
        value={mapping[module]?.loss_account_id || ""}
        onChange={(e) =>
          handleChange(module, "loss_account_id", Number(e.target.value))
        }
        className="border px-3 py-2 rounded"
      >
        <option value="">Select Loss Account</option>
        {Array.isArray(coaList) &&
          coaList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} - {c.name}
            </option>
          ))}
      </select>

      <Button onClick={() => saveMapping(module)}>
        Save {module}
      </Button>
    </div>
  );

  return (
    <div className="p-6">
      <Card className="p-5">
        <h2 className="text-lg font-semibold mb-4">
          FX Gain / Loss Mapping
        </h2>

        {loading ? (
          <div>Loading...</div>
        ) : (
          <div className="space-y-4">
            {renderRow("AR")}
            {renderRow("AP")}
          </div>
        )}
      </Card>
    </div>
  );
};

export default FXMapping;
import { useEffect, useState } from "react";
import api from "../../lib/api";

export default function PaymentModeSettings() {
  const [modes, setModes] = useState([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchModes = async () => {
    setLoading(true);
    try {
      const res = await api.get("/payment-modes");
      setModes(res.data);
      setError("");
    } catch (err: any) {
      setError("Failed to load payment modes");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchModes();
  }, []);

  const handleAdd = async (e: any) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.post("/payment-modes", { name, description });
      setName("");
      setDescription("");
      fetchModes();
    } catch (err: any) {
      setError(err.response?.data?.detail || "Failed to add payment mode");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto p-8">
      <h2 className="text-2xl font-bold mb-6">Payment Modes</h2>
      <form onSubmit={handleAdd} className="mb-8 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Mode Name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            required
            className="w-full border rounded px-3 py-2"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={e => setDescription(e.target.value)}
            className="w-full border rounded px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-blue-600 text-white rounded font-semibold"
          disabled={loading}
        >Add Payment Mode</button>
      </form>
      {error && <div className="text-red-600 mb-4">{error}</div>}
      <div className="bg-white rounded shadow p-4">
        <h3 className="text-lg font-bold mb-4">List of Payment Modes</h3>
        {loading ? (
          <div>Loading...</div>
        ) : (
          <table className="min-w-full text-sm border">
            <thead className="bg-slate-100">
              <tr>
                <th className="px-4 py-2 border">Sr. No</th>
                <th className="px-4 py-2 border">Mode Name</th>
                <th className="px-4 py-2 border">Description</th>
              </tr>
            </thead>
            <tbody>
              {modes.map((mode: any, idx: number) => (
                <tr key={mode.id}>
                  <td className="px-4 py-2 border text-center">{idx + 1}</td>
                  <td className="px-4 py-2 border font-semibold">{mode.name}</td>
                  <td className="px-4 py-2 border text-gray-600">{mode.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

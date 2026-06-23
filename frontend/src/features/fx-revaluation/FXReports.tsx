// frontend/src/features/fx-revaluation/FXReports.tsx
import { useEffect, useState } from "react";

export default function FXReports() {

  const [runs, setRuns] = useState([]);

  useEffect(() => {
    fetch("/api/v1/fx/reports/runs?module=AP&company_key=1")
      .then(res => res.json())
      .then(setRuns);
  }, []);

  return (
    <div>
      <h2>FX Revaluation Runs</h2>

      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Gain</th>
            <th>Loss</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r: any) => (
            <tr key={r.id}>
              <td>{r.date}</td>
              <td>{r.gain}</td>
              <td>{r.loss}</td>
              <td>{r.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
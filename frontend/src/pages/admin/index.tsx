import { useState } from "react";
import { requireSignIn, useUser } from "../../lib/auth";
import Exercises from "./Exercises";
import { Choice } from "./parts";
import Usage from "./Usage";
import Workouts from "./Workouts";

export default function Admin() {
  const user = useUser();
  const [tab, setTab] = useState<"usage" | "exercises">("usage");

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-4xl">Admin</h1>
      {!user ? (
        <div className="mt-6">
          <p className="mb-4 text-lg">Sign in with an admin account to see this page.</p>
          <button
            className="btn btn-main"
            onClick={() => void requireSignIn("Sign in as an admin")}
          >
            Sign in
          </button>
        </div>
      ) : !user.is_admin ? (
        <p className="mt-6 text-lg">Admins only</p>
      ) : (
        <>
          <div className="mt-5">
            <Choice
              label="Section"
              options={[
                ["usage", "Usage"],
                ["exercises", "Exercises"],
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
          {tab === "usage" ? (
            <>
              <Usage />
              <Workouts />
            </>
          ) : (
            <Exercises />
          )}
        </>
      )}
    </div>
  );
}

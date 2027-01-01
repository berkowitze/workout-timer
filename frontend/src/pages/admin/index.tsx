import { useState } from "react";
import { requireSignIn, useUser } from "../../lib/auth";
import Exercises from "./Exercises";
import { Choice } from "./parts";
import Usage from "./Usage";
import Visitors from "./Visitors";
import Workouts from "./Workouts";

export default function Admin() {
  const user = useUser();
  const [tab, setTab] = useState<"usage" | "exercises">("usage");

  return (
    <div className="mx-auto max-w-4xl px-4 pt-6 pb-16 sm:pt-10">
      <h1 className="display text-5xl sm:text-6xl">Admin</h1>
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
              <Visitors />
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

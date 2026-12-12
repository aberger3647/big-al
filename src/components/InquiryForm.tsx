import { useEffect, useRef, useState, type FormEvent } from "react";
import { useForm } from "react-hook-form";
import {
  getInquiryChallenge,
  submitInquiry,
  type InquiryPayload,
} from "../utils/submitInquiry";
import { inquiryValidators, type InquiryField } from "../utils/validateInquiry";

type FormData = Omit<InquiryPayload, "challenge" | "goals" | "interests"> & {
  goals: string[];
  interests: string[];
};

const contactFields = [
  { name: "fname", label: "First Name", type: "text", autoComplete: "given-name" },
  { name: "lname", label: "Last Name", type: "text", autoComplete: "family-name" },
  { name: "email", label: "Email Address", type: "email", autoComplete: "email" },
  { name: "phone", label: "Phone Number (optional)", type: "tel", autoComplete: "tel" },
] as const;

const groups = [
  {
    name: "goals",
    legend: "Your Goals (optional)",
    options: [
      ["stronger", "Get Stronger"],
      ["health", "Health & Longevity"],
      ["muscle", "Build Muscle"],
      ["performance", "Athletic Performance"],
      ["weight", "Lose Weight"],
    ],
  },
  {
    name: "interests",
    legend: "Your Interests (optional)",
    options: [
      ["learn", "Learn to Lift"],
      ["powerlifting", "Compete in Powerlifting"],
      ["calisthenics", "Work on Calisthenics Skills"],
      ["handstands", "Learn Handstands"],
    ],
  },
] as const;

const notices = {
  unavailable: "The form could not be prepared. Please try again.",
  expired: "Your form session expired. Prepare the form again, then submit your answers.",
  limited: "Too many submissions. Your answers are still here. Please try again later.",
  failed: "We couldn’t confirm your submission. Your answers are still here. Please try again.",
  success: "You're on the list! I'll reach out as soon as a spot opens.",
};

type Status = "preparing" | "ready" | "sending" | keyof typeof notices;

const focusStyle =
  "scroll-mt-24 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

export const InquiryForm = () => {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    reset,
  } = useForm<FormData>({
    // Reset both the inputs and React's tracked values, even for a repeated paste.
    defaultValues: {
      fname: "",
      lname: "",
      email: "",
      phone: "",
      message: "",
      "bot-field": "",
      goals: [],
      interests: [],
    },
  });

  const [status, setStatus] = useState<Status>("preparing");
  const challenge = useRef("");
  const submitting = useRef(false);
  const retrying = useRef(false);
  const submitButton = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const busy = status === "preparing" || status === "sending";
  const needsPreparation = status === "unavailable" || status === "expired";
  const disabled = busy || status === "success";
  const progress = status === "preparing" ? "Preparing form..." : "Joining...";
  const action = needsPreparation ? "Prepare form again" : "Join the Waitlist";

  useEffect(() => {
    if (status !== "preparing") return;
    let ignore = false;

    async function prepare() {
      const result = await getInquiryChallenge().catch(() => ({ challenge: "" }));
      if (ignore) return;
      challenge.current = result.challenge || "";
      setStatus(challenge.current ? "ready" : "unavailable");
    }

    void prepare();
    return () => {
      ignore = true;
    };
  }, [status]);

  useEffect(() => {
    if (busy) return;
    const active = document.activeElement;
    if (retrying.current) {
      // Restore focus lost to the disabled button, unless the user moved on.
      if (active === document.body) submitButton.current?.focus();
      retrying.current = false;
      return;
    }

    if (status === "unavailable" || status === "ready") return;
    if (active === document.body || submitButton.current?.form?.contains(active)) {
      notice.current?.focus();
    }
  }, [busy, status]);

  const confirm = () => {
    reset();
    setStatus("success");
  };

  const send = handleSubmit(async (data) => {
    // Honeypot: a real user never fills this; pretend success and bail.
    if (data["bot-field"]) return confirm();

    const payload: InquiryPayload = {
      fname: data.fname.trim(),
      lname: data.lname.trim(),
      email: data.email.trim(),
      phone: data.phone.trim(),
      goals: data.goals.join(", "),
      interests: data.interests.join(", "),
      message: data.message.trim(),
      "bot-field": "",
      challenge: challenge.current,
    };

    // JSON escaping can exceed the request limit even for a short message.
    if (JSON.stringify(payload).length > 12_000) {
      setError(
        "message",
        { type: "size", message: "The form is too large. Shorten your message and try again." },
        { shouldFocus: true },
      );
      return;
    }

    setStatus("sending");
    const result = await submitInquiry(payload);
    if (result.success) {
      confirm();
    } else if (result.error === "This form session expired. Refresh the page and try again.") {
      setStatus("expired");
    } else if (result.error === "Too many submissions. Please try again later.") {
      setStatus("limited");
    } else {
      setStatus("failed");
    }
  });

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Validation itself is async. Two submit events can precede the disabled render.
    if (submitting.current || disabled || needsPreparation || !challenge.current) return;
    submitting.current = true;
    setStatus("ready");
    try {
      await send();
    } catch {
      setStatus("failed");
    } finally {
      submitting.current = false;
    }
  };

  const fieldProps = (name: InquiryField) => ({
    ...register(name, { validate: inquiryValidators[name] }),
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const fieldError = (name: InquiryField) => errors[name] && (
    <p id={`${name}-error`} className="mt-1 inline-block bg-red-700 px-2 py-0.5 text-sm text-white">
      {errors[name].message}
    </p>
  );

  return (
    <form
      className="p-6 border bg-brand-orange m-4 md:max-w-3xl w-full min-w-0"
      aria-labelledby="waitlist-title"
      noValidate
      onSubmit={onSubmit}
      onChange={() => {
        if (status === "success" || status === "failed") setStatus("ready");
      }}
    >
      {/* Honeypot: hidden from humans; bots that auto-fill forms reveal themselves. */}
      <p className="hidden" aria-hidden="true">
        <label>
          Don't fill this out if you're human:
          <input tabIndex={-1} autoComplete="off" {...register("bot-field")} />
        </label>
      </p>
      <h2 id="waitlist-title" className="ba-form-title mb-8 text-black text-center">
        Join the Waitlist
      </h2>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {busy ? progress : Object.values(errors)[0]?.message}
      </p>
      <fieldset disabled={status === "sending"} className="min-w-0 flex flex-col gap-8">
        <legend className="sr-only">Waitlist details</legend>
        <div className="flex flex-col gap-4">
          {contactFields.map(({ name, label, type, autoComplete }) => (
            <div key={name} className="sm:flex sm:items-center">
              <label htmlFor={name} className="block sm:w-32 text-left text-sm text-black">
                {label}:
              </label>
              <div className="flex-1 min-w-0">
                <input
                  type={type}
                  id={name}
                  autoComplete={autoComplete}
                  required={name !== "phone"}
                  {...fieldProps(name)}
                  className={`border bg-white px-2 py-1 w-full aria-[invalid=true]:border-red-700 ${focusStyle}`}
                />
                {fieldError(name)}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {groups.map(({ name, legend, options }) => (
            <fieldset key={name} className="min-w-0">
              <legend className="text-xl mb-4 text-black text-center w-full">
                {legend}:
              </legend>
              <div className="flex flex-col gap-y-1 w-fit mx-auto">
                {options.map(([id, label]) => (
                  <div key={id} className="flex items-center min-h-9">
                    <input
                      type="checkbox"
                      id={id}
                      value={label}
                      {...register(name)}
                      className={`mr-2 ${focusStyle}`}
                    />
                    <label htmlFor={id} className="text-black">{label}</label>
                  </div>
                ))}
              </div>
            </fieldset>
          ))}
        </div>

        <div>
          <label htmlFor="message" className="block text-xl mb-4 text-black text-center">
            Message (optional):
          </label>
          <textarea
            id="message"
            {...fieldProps("message")}
            className={`border h-64 w-full p-6 bg-white aria-[invalid=true]:border-red-700 ${focusStyle}`}
            placeholder="Optional: tell me about yourself and your fitness goals..."
          />
          {fieldError("message")}
        </div>
      </fieldset>

      {!busy && status !== "ready" && (
        <div
          ref={notice}
          id="waitlist-notice"
          tabIndex={-1}
          className={`mt-4 border px-4 py-3 ${focusStyle} ${
            status === "success" ? "bg-brand-teal-200 text-black" : "bg-red-100 text-red-800"
          }`}
          role={status === "success" ? "status" : "alert"}
        >
          {notices[status]}
        </div>
      )}

      <div className="flex justify-center my-6">
        <button
          ref={submitButton}
          type={needsPreparation ? "button" : "submit"}
          onClick={needsPreparation ? () => {
            retrying.current = true;
            setStatus("preparing");
          } : undefined}
          disabled={disabled}
          aria-busy={busy}
          aria-describedby={needsPreparation ? "waitlist-notice" : undefined}
          className={`border py-2 px-4 rounded-md bg-brand-yellow hover:bg-brand-yellow-hover disabled:cursor-not-allowed ${focusStyle}`}
        >
          {busy ? progress : status === "success" ? "Joined" : action}
        </button>
      </div>
    </form>
  );
};

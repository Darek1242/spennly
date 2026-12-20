import { useState, useEffect } from "react";
import { registerLocale } from "react-datepicker";
import { pl } from "date-fns/locale/pl";
import "react-datepicker/dist/react-datepicker.css";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { BudgetSummary } from "./components/BudgetSummary";
import { TransactionForms } from "./components/TransactionForms";
import { TransactionList } from "./components/TransactionList";
import { ReportView } from "./components/ReportView";
import { ChartComponent } from "./components/ChartComponent";
import { IncomeHistory } from "./components/IncomeHistory";
import { CategoryManager } from "./components/CategoryManager";
import { WalletItem } from "./components/WalletItem";
import { MonthPicker } from "./components/MonthPicker";
import { DeleteConfirmModal } from "./components/DeleteConfirmModal";
import { supabase } from "./supabaseClient";
import { Auth } from "./components/Auth";
import { LoadingSpinner } from "./components/LoadingSpinner";
import { PremiumRequiredModal } from "./components/PremiumRequiredModal";
registerLocale("pl", pl);
import {
  ChevronLeft,
  ChevronRight,
  Wallet as WalletIcon,
  Settings,
  HelpCircle,
  Trash2,
  Edit2,
  X,
  ChevronDown,
  Plus,
} from "lucide-react";
export default function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [premiumExpiry, setPremiumExpiry] = useState<string | null>(null);
  const [premiumUntil, setPremiumUntil] = useState<string | null>(null);

  // 1. Dodajmy wyciąganie parametrów z URL
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get("mode") === "signup"; // Zwróci true jeśli w URL jest ?mode=signup

  const [activeTab, setActiveTab] = useState<"dashboard" | "reports">(
    "dashboard",
  );
  const [currentDate, setCurrentDate] = useState(new Date());

  // NOWE STANY DLA PORTFELI
  const [activeWalletId, setActiveWalletId] = useState<number | null>(null);
  const [walletToDelete, setWalletToDelete] = useState<any>(null);

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isPremiumRequiredOpen, setIsPremiumRequiredOpen] = useState(false);
  const [newWalletName, setNewWalletName] = useState("");
  const [editingWallet, setEditingWallet] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [editingIncome, setEditingIncome] = useState<{
    id: number;
    amount: number | string;
  } | null>(null);
  const [editingExpense, setEditingExpense] = useState<any | null>(null);
  const [editingPassword, setEditingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(() => {
    return localStorage.getItem("isResettingPassword") === "true";
  });

  const [isPremiumModalOpen, setIsPremiumModalOpen] = useState(false);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(false);

  const checkPremiumStatus = async () => {
    const { data } = await supabase
      .from("profiles")
      .select("is_premium")
      .eq("id", session.user.id)
      .single();
    return data?.is_premium;
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      // Ważne: To musi być adres Twojej aplikacji (np. https://app.spennly.pl)
      redirectTo: `${window.location.origin}/`,
    });
    if (error) alert(error.message);
    else alert("Sprawdź e-mail!");
  };

  useEffect(() => {
    // Wykresy załadują się z 500ms opóźnieniem po załadowaniu strony
    const timer = setTimeout(() => setShowCharts(true), 500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setLoading(false);

      // Jeśli użytkownik przyszedł z linku resetującego hasło
      if (event === "PASSWORD_RECOVERY") {
        setEditingPassword(true); // Otwiera modal zmiany hasła
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const syncData = async (userId: string) => {
    // 1. Najpierw pobierz portfele z Supabase
    let { data: wallets } = await supabase
      .from("wallets")
      .select("*")
      .eq("user_id", userId);

    // Jeśli baza jest pusta, to faktycznie trzeba stworzyć portfel
    if (!wallets || wallets.length === 0) {
      const { data: newWallet } = await supabase
        .from("wallets")
        .insert({ name: "Portfel Główny", user_id: userId })
        .select()
        .single();
      if (newWallet) wallets = [newWallet];
    }

    if (wallets) {
      await db.wallets.clear();
      await db.wallets.bulkPut(wallets);
      // Ustaw aktywny portfel jeśli żaden nie jest wybrany
      if (!activeWalletId) setActiveWalletId(wallets[0].id);
    }

    // 2. Pobieramy profil i status Premium
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_premium, premium_until") // Dodaj premium_until
      .match({ id: userId }) // Czasem .match działa stabilniej niż .eq
      .single();
    if (profile) {
      setIsPremium(profile.is_premium);

      setPremiumExpiry(profile.premium_until);
    }

    // 3. Pobieramy resztę danych (expenses, incomes, categories)
    const { data: expenses } = await supabase
      .from("expenses")
      .select("*")
      .eq("user_id", userId);
    const { data: incomes } = await supabase
      .from("incomes")
      .select("*")
      .eq("user_id", userId);
    const { data: categories } = await supabase
      .from("categories")
      .select("*")
      .eq("user_id", userId);

    if (expenses) {
      await db.expenses.clear();
      const formatted = expenses.map((e) => ({ ...e, date: new Date(e.date) }));
      await db.expenses.bulkPut(formatted);
    }

    if (incomes) {
      await db.incomes.clear();
      const formatted = incomes.map((i) => ({ ...i, date: new Date(i.date) }));
      await db.incomes.bulkPut(formatted);
    }

    if (categories) {
      await db.categories.clear();
      await db.categories.bulkPut(categories);
    }
  };

  useEffect(() => {
    if (session) {
      syncData(session.user.id);
    }
  }, [session]);

  const allWallets = useLiveQuery(() => db.wallets.toArray());
  const activeWallet = allWallets?.find((w) => w.id === activeWalletId);

  useEffect(() => {
    if (!isPremium && allWallets && allWallets.length > 0) {
      const mainWallet = allWallets.sort(
        (a, b) => (a.id || 0) - (b.id || 0),
      )[0];
      // Zmieniamy tylko aktywny portfel, bez pokazywania alertu
      if (activeWalletId !== mainWallet.id) {
        setActiveWalletId(mainWallet.id || null);
      }
    }
  }, [isPremium, allWallets]);

  const handleCheckout = async (
    priceId: string,
    isSubscription: boolean = false,
  ) => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke(
        "create-checkout-session",
        {
          body: {
            userId: session.user.id,
            userEmail: session.user.email,
            returnUrl: window.location.origin,
            priceId: priceId,
            isSubscription: isSubscription, // Przekazujemy to do funkcji Supabase
          },
        },
      );
      if (error) throw error;
      if (data?.url) window.location.href = data.url;
    } catch (err: any) {
      alert("Błąd: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManageSubscription = async () => {
    setLoading(true);
    try {
      // Pobieramy ID klienta ze Stripe przypisane do użytkownika
      const { data: profile } = await supabase
        .from("profiles")
        .select("stripe_customer_id") // Upewnij się, że używasz podkreślnika!
        .eq("id", session.user.id)
        .single();

      if (!profile?.stripe_customer_id) {
        alert("Nie znaleziono subskrypcji dla tego konta.");
        return;
      }

      // Wywołujemy funkcję w Supabase, która wygeneruje link do portalu
      const { data, error } = await supabase.functions.invoke(
        "create-portal-link",
        {
          body: {
            userId: session.user.id,
            stripeCustomerId: profile.stripe_customer_id,
          },
          // Dodaj to, żeby wymusić nagłówki
          headers: {
            "Content-Type": "application/json",
          },
        },
      );
      if (error) throw error;
      if (data?.url) {
        window.location.href = data.url; // Przekierowanie do portalu Stripe
      }
    } catch (err: any) {
      alert("Błąd: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleAddWallet = async () => {
    // Sprawdzenie Premium: darmowy użytkownik może mieć max 1 portfel (tylko ten domyślny)
    if (!isPremium && (allWallets?.length || 0) >= 1) {
      setIsPremiumModalOpen(true);
      return;
    }

    if (!newWalletName.trim()) return;

    const { data, error } = await supabase
      .from("wallets")
      .insert({ name: newWalletName, user_id: session.user.id })
      .select()
      .single();

    if (!error && data) {
      await db.wallets.add(data);
      setNewWalletName("");
      setActiveWalletId(data.id);
      setIsWalletModalOpen(false);
    }
  };

  const handleRenameWallet = async (id: number, name: string) => {
    const { error } = await supabase
      .from("wallets")
      .update({ name })
      .eq("id", id);
    if (!error) {
      await db.wallets.update(id, { name });
    }
  };

  const month = currentDate.getMonth();
  const year = currentDate.getFullYear();

  // AKTUALIZACJA QUERY DLA DEXIE (filtrowanie po portfelu)
  const expenses = useLiveQuery(
    () =>
      db.expenses
        .where("wallet_id")
        .equals(activeWalletId || 0)
        .toArray(),
    [activeWalletId],
  );

  const incomes = useLiveQuery(
    () =>
      db.incomes
        .where("wallet_id")
        .equals(activeWalletId || 0)
        .toArray(),
    [activeWalletId],
  );

  const categories = useLiveQuery(
    () =>
      db.categories
        .where("wallet_id")
        .equals(activeWalletId || 0)
        .toArray(),
    [activeWalletId],
  );
  const filteredExpenses =
    expenses?.filter((e) => {
      const d = new Date(e.date);
      return d.getMonth() === month && d.getFullYear() === year;
    }) || [];

  const filteredIncomes =
    incomes?.filter((i) => {
      const d = new Date(i.date);
      return d.getMonth() === month && d.getFullYear() === year;
    }) || [];

  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  const totalIncome = filteredIncomes.reduce((sum, i) => sum + i.amount, 0);
  const balance = totalIncome - totalExpenses;

  // Obliczanie dni do końca (zakładając, że premium_until to string ISO z bazy)
  const daysUntilExpiry =
    allWallets && session && premiumExpiry
      ? (() => {
          const expiryDate = new Date(premiumExpiry);
          const today = new Date();
          const diffTime = expiryDate.getTime() - today.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          return diffDays;
        })()
      : null;

  // Logika obliczania dni (wstaw to przed 'return')
  const getDaysLeft = () => {
    if (!premiumUntil) return null;
    const expiry = new Date(premiumUntil);
    const now = new Date();
    const diffTime = expiry.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const daysLeft = getDaysLeft();

  if (loading) return <LoadingSpinner />;
  if (!session) return <Auth initialMode={initialMode} />;

  return (
    <div className="min-h-screen bg-gray-100 p-6">
      {/* GÓRNY PASEK - SELEKTOR PORTFELI */}

      <div className="max-w-6xl mx-auto mb-4 flex justify-between items-center gap-2 px-2">
        {/* LEWA STRONA: Selektor portfeli - z ograniczeniem szerokości */}
        <div className="flex items-center gap-3 bg-white p-2 rounded-2xl shadow-sm border border-gray-100 max-w-[70%]">
          <div className="bg-blue-600 p-2 rounded-xl text-white shrink-0">
            <WalletIcon size={20} />
          </div>

          <div className="relative">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-2 font-bold text-gray-800 outline-none bg-transparent cursor-pointer"
            >
              {activeWallet?.name || "Wybierz portfel"}
              <ChevronDown size={16} />
            </button>

            {isDropdownOpen && (
              <div className="absolute top-12 left-0 w-48 bg-white border border-gray-100 shadow-xl rounded-2xl p-2 z-[60]">
                {allWallets?.map((w) => (
                  <button
                    key={w.id}
                    onClick={() => {
                      const isMain =
                        allWallets.findIndex((x) => x.id === w.id) === 0;
                      if (!isPremium && !isMain) {
                        setIsPremiumModalOpen(true);
                      } else {
                        setActiveWalletId(w.id!);
                      }
                      setIsDropdownOpen(false);
                    }}
                    className="w-full text-left p-3 hover:bg-gray-50 rounded-xl font-medium"
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {!isPremium ? (
            <span className="text-[10px] bg-yellow-100 text-yellow-700 px-2 py-1 rounded-lg font-bold shrink-0">
              FREE
            </span>
          ) : (
            <span className="text-[10px] bg-purple-100 text-purple-700 px-2 py-1 rounded-lg font-bold shrink-0">
              PREMIUM
            </span>
          )}
        </div>

        {/* PRAWA STRONA: Przyciski - stała szerokość */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() =>
              window.open("https://spennly.pl/#instrukcja", "_blank")
            }
            className="bg-white p-3 rounded-2xl shadow-sm border border-gray-100 hover:bg-gray-50 transition text-gray-600"
          >
            <HelpCircle size={20} />
          </button>

          <button
            onClick={() => setIsWalletModalOpen(true)}
            className="bg-white p-3 rounded-2xl shadow-sm border border-gray-100 hover:bg-gray-50 transition"
          >
            <Settings size={20} className="text-gray-600" />
          </button>
        </div>
      </div>

      {/* Pasek nawigacji - Zakładki + Data + Wyloguj */}
      <div className="max-w-6xl mx-auto mb-6 flex flex-col md:flex-row justify-between items-center bg-white p-2 rounded-2xl shadow-sm border border-gray-100 gap-4">
        {/* Lewa: Zakładki */}
        <div className="flex bg-gray-100 p-1 rounded-2xl w-full md:w-auto justify-center">
          <button
            onClick={() => setActiveTab("dashboard")}
            className={`px-8 py-2 rounded-xl font-bold transition flex-1 md:flex-none ${activeTab === "dashboard" ? "bg-gray-800 text-white shadow-sm" : "text-gray-500"}`}
          >
            Operacje
          </button>
          <button
            onClick={() => setActiveTab("reports")}
            className={`px-8 py-2 rounded-xl font-bold transition flex-1 md:flex-none ${activeTab === "reports" ? "bg-gray-800 text-white shadow-sm" : "text-gray-500"}`}
          >
            Raporty
          </button>
        </div>

        {/* Środek: Data */}
        <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-2xl shadow-sm border border-gray-100 w-full md:w-auto justify-center">
          <button
            onClick={() => setCurrentDate(new Date(year, month - 1))}
            className="p-2 hover:bg-gray-100 rounded-lg text-gray-800"
          >
            <ChevronLeft size={20} />
          </button>

          <MonthPicker currentDate={currentDate} onChange={setCurrentDate} />
          <button
            onClick={() => setCurrentDate(new Date(year, month + 1))}
            className="p-2 hover:bg-gray-100 rounded-lg text-gray-800"
          >
            <ChevronRight size={20} />
          </button>
        </div>

        {/* Prawy: Wyloguj w kafelku */}
        <button
          onClick={() => supabase.auth.signOut()}
          className="bg-red-50 text-red-600 px-6 py-2 rounded-2xl font-bold hover:bg-red-100 transition w-full md:w-auto text-center"
        >
          Wyloguj
        </button>
      </div>

      {/* --- TU WKLEJ Pasek Premium --- */}
      {isPremium && daysLeft !== null && daysLeft <= 3 && (
        <div className="max-w-6xl mx-auto mb-6 bg-yellow-100 border border-yellow-200 text-yellow-800 p-4 rounded-2xl font-bold flex justify-between items-center shadow-sm">
          <span>
            🚀 Twoje Premium wygasa za{" "}
            {daysLeft > 0 ? daysLeft : "mniej niż dzień"}!
          </span>
          <button
            onClick={() => setIsPackageModalOpen(true)}
            className="bg-yellow-500 text-white px-4 py-2 rounded-xl hover:bg-yellow-600 transition"
          >
            Odnów teraz
          </button>
        </div>
      )}
      {/* ------------------------------- */}

      <button
        onClick={() => setIsTransactionModalOpen(true)}
        className="md:hidden w-full bg-blue-600 text-white p-4 rounded-2xl font-bold shadow-lg mb-6 flex items-center justify-center gap-2"
      >
        <Plus size={20} /> Dodaj operację
      </button>

      {activeTab === "dashboard" ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 max-w-6xl mx-auto">
          <div className="flex flex-col gap-6">
            <BudgetSummary
              balance={balance}
              totalIncome={totalIncome}
              totalExpenses={totalExpenses}
            />
            <IncomeHistory
              incomes={filteredIncomes || []}
              onEdit={setEditingIncome}
            />
            {showCharts ? (
              <ChartComponent
                expenses={filteredExpenses}
                categories={categories || []}
              />
            ) : (
              <div className="h-64 flex items-center justify-center text-gray-400">
                Ładowanie wykresu...
              </div>
            )}
          </div>

          <div className="flex flex-col gap-6">
            {/* 2. Formularz desktopowy */}
            <div className="hidden md:flex flex-col gap-6">
              <TransactionForms
                categories={categories || []}
                userId={session.user.id}
                walletId={activeWalletId}
              />
              <CategoryManager
                walletId={activeWalletId}
                isPremium={isPremium}
                setIsPremiumRequiredOpen={setIsPremiumRequiredOpen}
              />
            </div>
            <TransactionList
              expenses={filteredExpenses}
              onEditExpense={setEditingExpense}
            />
          </div>
        </div>
      ) : (
        <ReportView walletId={activeWalletId} />
      )}

      {/* Modal Edycji Wpłaty */}
      {editingIncome && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl">
            <h2 className="font-bold text-lg mb-4">Edytuj wpłatę</h2>
            <input
              type="text"
              inputMode="decimal"
              // Używamy stringa do wyświetlania, żeby uniknąć NaN
              value={editingIncome.amount}
              onChange={(e) => {
                const val = e.target.value.replace(",", ".");
                // Pozwalamy na pusty ciąg, cyfry i jedną kropkę
                if (val === "" || /^\d*\.?\d*$/.test(val)) {
                  setEditingIncome({ ...editingIncome, amount: val });
                }
              }}
              className="w-full border p-3 rounded-xl mb-6 outline-none focus:ring-2 focus:ring-green-500"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setEditingIncome(null)}
                className="flex-1 p-3 rounded-xl bg-gray-200 font-bold hover:bg-gray-300 transition"
              >
                Anuluj
              </button>
              <button
                onClick={async () => {
                  setLoading(true);
                  // Konwertujemy na liczbę dopiero przy kliknięciu "Zapisz"
                  const finalAmount = parseFloat(
                    editingIncome.amount.toString(),
                  );

                  const { error } = await supabase
                    .from("incomes")
                    .update({ amount: finalAmount })
                    .eq("id", editingIncome.id)
                    .eq("user_id", session.user.id);
                  if (!error) {
                    await db.incomes.update(editingIncome.id, {
                      amount: finalAmount,
                    });
                    setEditingIncome(null);
                  } else {
                    alert("Błąd: " + error.message);
                  }
                  setLoading(false);
                }}
                className="flex-1 p-3 rounded-xl bg-green-600 text-white font-bold hover:bg-green-700 transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                ) : (
                  "Zapisz"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edycji Wydatku */}
      {editingExpense && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl">
            <h2 className="font-bold text-lg mb-4">Edytuj wydatek</h2>
            <input
              type="text"
              inputMode="decimal"
              value={editingExpense.amount}
              onChange={(e) => {
                const val = e.target.value.replace(",", ".");
                if (/^\d*\.?\d*$/.test(val)) {
                  setEditingExpense({ ...editingExpense, amount: val });
                }
              }}
              className="w-full border p-3 rounded-xl mb-6 outline-none focus:ring-2 focus:ring-green-500"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setEditingExpense(null)}
                className="flex-1 p-3 rounded-xl bg-gray-200 font-bold hover:bg-gray-300 transition"
              >
                Anuluj
              </button>
              <button
                onClick={async () => {
                  setLoading(true);
                  const amount = parseFloat(editingExpense.amount);
                  const { error } = await supabase
                    .from("expenses")
                    .update({ amount: amount })
                    .eq("id", editingExpense.id)
                    .eq("user_id", session.user.id);
                  if (!error) {
                    await db.expenses.update(editingExpense.id, {
                      amount: amount,
                    });
                    setEditingExpense(null);
                  } else {
                    alert("Błąd: " + error.message);
                  }
                  setLoading(false);
                }}
                className="flex-1 p-3 rounded-xl bg-green-600 text-white font-bold hover:bg-green-700 transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                ) : (
                  "Zapisz"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal edycji nazwy portfela */}
      {editingWallet && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[100]">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl">
            <h2 className="font-bold text-xl mb-4">Zmień nazwę</h2>
            <input
              className="w-full border p-3 rounded-xl mb-6 outline-none focus:ring-2 focus:ring-blue-500"
              value={editingWallet.name}
              onChange={(e) =>
                setEditingWallet({ ...editingWallet, name: e.target.value })
              }
            />
            <div className="flex gap-2">
              <button
                onClick={() => setEditingWallet(null)}
                className="flex-1 p-3 bg-gray-100 rounded-xl font-bold"
              >
                Anuluj
              </button>
              <button
                onClick={async () => {
                  setLoading(true);
                  await handleRenameWallet(
                    editingWallet.id,
                    editingWallet.name,
                  );
                  setEditingWallet(null);
                  setLoading(false);
                }}
                className="flex-1 p-3 bg-blue-600 text-white rounded-xl font-bold flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                ) : (
                  "OK"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {walletToDelete && (
        <DeleteConfirmModal
          isOpen={!!walletToDelete}
          onClose={() => setWalletToDelete(null)}
          onConfirm={async () => {
            // Usuwamy z Supabase i DB
            await supabase.from("wallets").delete().eq("id", walletToDelete.id);
            await db.wallets.delete(walletToDelete.id!);

            // Odświeżamy aktywny portfel
            const remaining = allWallets?.filter(
              (w) => w.id !== walletToDelete.id,
            );
            if (remaining && remaining.length > 0) {
              setActiveWalletId(remaining[0].id!);
            } else {
              setActiveWalletId(null);
            }
            setWalletToDelete(null);
          }}
          message={`Czy na pewno chcesz usunąć portfel "${walletToDelete.name}" i wszystkie dane z nim związane?`}
        />
      )}

      {isWalletModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl">
            {/* NAGŁÓWEK Z KRZYŻYKIEM */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="font-bold text-xl text-gray-800">
                Twoje Portfele
              </h2>
              <button
                onClick={() => setIsWalletModalOpen(false)}
                className="p-1 hover:bg-gray-100 rounded-full transition"
              >
                <X size={24} className="text-gray-500" />
              </button>
            </div>

            {/* Lista portfeli */}
            <div className="space-y-3 mb-6">
              {allWallets?.map((w) => (
                <WalletItem
                  key={w.id}
                  wallet={w}
                  isPremium={isPremium}
                  onEditClick={(wallet: any) => setEditingWallet(wallet)} // Otwiera modal
                  onDelete={() => setWalletToDelete(w)}
                  deleteButton={
                    allWallets.length > 1 && (
                      <button
                        onClick={() => setWalletToDelete(w)} // Ustawiamy portfel do usunięcia
                        className="text-red-500 hover:text-red-700 p-2"
                      >
                        <Trash2 size={20} />
                      </button>
                    )
                  }
                />
              ))}
            </div>
            {/* Dodawanie portfela */}
            {isPremium ? (
              <div className="flex gap-2 mb-6">
                <input
                  value={newWalletName}
                  onChange={(e) => setNewWalletName(e.target.value)}
                  placeholder="Nazwa nowego portfela..."
                  className="flex-1 border-2 border-gray-100 p-3 rounded-2xl outline-none focus:border-blue-500"
                />
                <button
                  onClick={handleAddWallet}
                  className="bg-blue-600 text-white px-5 rounded-2xl font-bold hover:bg-blue-700"
                >
                  +
                </button>
              </div>
            ) : (
              <div className="bg-yellow-50 p-4 rounded-2xl mb-6 text-center">
                <p className="text-sm text-yellow-800 font-medium">
                  Wersja Free: 1 portfel
                </p>
              </div>
            )}

            {/* Przycisk Premium / Zarządzaj */}
            {isPremium && (
              <button
                onClick={handleManageSubscription}
                className="w-full p-3 bg-white border-2 border-gray-200 rounded-2xl font-bold text-gray-700 hover:bg-gray-50 transition mb-4"
              >
                Zarządzaj subskrypcją
              </button>
            )}
            {/* Przycisk wewnątrz Twojego istniejącego modala "Twoje Portfele" */}
            {!isPremium && (
              <button
                onClick={() => {
                  // 1. Zamykamy modal portfeli
                  setIsWalletModalOpen(false);
                  // 2. Otwieramy modal z planami (ten, który już masz!)
                  setIsPackageModalOpen(true);
                }}
                className="w-full bg-blue-600 text-white p-4 rounded-2xl font-bold mb-4 shadow-lg hover:bg-blue-700 transition"
              >
                🚀 Ulepsz do Premium
              </button>
            )}
            <button
              onClick={() => setIsWalletModalOpen(false)}
              className="w-full mt-6 p-3 bg-gray-100 rounded-xl font-bold text-gray-600 hover:bg-gray-200 transition"
            >
              Zamknij
            </button>
          </div>
        </div>
      )}

      {/* Modal Transakcji mobilny */}
      {isTransactionModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          {/* Główny kontener modala - max-h-[85vh] i flex-col zapewnią, że nie wyjdzie poza ekran */}
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl flex flex-col max-h-[85vh]">
            {/* 1. Nagłówek - przyklejony do góry */}
            <div className="shrink-0 mb-4">
              <h2 className="font-bold text-xl text-gray-800">Dodaj wydatek</h2>
            </div>

            {/* 2. Treść - to będzie się przewijać (overflow-y-auto) */}
            <div className="flex-1 overflow-y-auto pr-2">
              <TransactionForms
                categories={categories || []}
                userId={session.user.id}
                walletId={activeWalletId}
              />
              <div className="mt-4">
                <CategoryManager
                  walletId={activeWalletId}
                  isPremium={isPremium}
                  setIsPremiumRequiredOpen={setIsPremiumRequiredOpen}
                />
              </div>
            </div>

            {/* 3. Przycisk Zamknij - przyklejony do dołu */}
            <div className="shrink-0 pt-4 mt-2 border-t border-gray-100">
              <button
                onClick={() => setIsTransactionModalOpen(false)}
                className="w-full p-3 bg-gray-100 rounded-xl font-bold text-gray-600 hover:bg-gray-200 transition"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal wyboru pakietu */}
      {isPackageModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm shadow-xl">
            <h2 className="font-bold text-xl mb-6 text-center text-gray-800">
              Wybierz swój plan
            </h2>
            <div className="space-y-3">
              {/* Subskrypcja - wyróżniona */}
              <button
                onClick={() =>
                  handleCheckout("price_1UX0WeRvPpCMDXU634Zkg5pf", true)
                }
                className="w-full p-4 border-2 border-blue-600 rounded-2xl text-blue-600 font-bold hover:bg-blue-50 transition"
              >
                Miesięczna subskrypcja (Karta)
              </button>

              {/* Pakiety BLIK */}
              <button
                onClick={() =>
                  handleCheckout("price_1UX0Y1RvPpCMDXU6XTttyo5s", false)
                }
                className="w-full p-4 bg-gray-50 rounded-2xl font-bold hover:bg-gray-100 transition text-gray-700"
              >
                Pakiet 3 miesiące (BLIK)
              </button>
              <button
                onClick={() =>
                  handleCheckout("price_1UX0YTRvPpCMDXU6Lj2xZjEt", false)
                }
                className="w-full p-4 bg-gray-50 rounded-2xl font-bold hover:bg-gray-100 transition text-gray-700"
              >
                Pakiet 6 miesięcy (BLIK)
              </button>
              <button
                onClick={() =>
                  handleCheckout("price_1UX0YyRvPpCMDXU6kPkSOmri", false)
                }
                className="w-full p-4 bg-gray-50 rounded-2xl font-bold hover:bg-gray-100 transition text-gray-700"
              >
                Pakiet 12 miesięcy (BLIK)
              </button>
            </div>

            <button
              onClick={() => setIsPackageModalOpen(false)}
              className="w-full mt-6 p-3 bg-gray-800 text-white rounded-2xl font-bold hover:bg-gray-900 transition"
            >
              Zamknij
            </button>
          </div>
        </div>
      )}

      {isPremiumRequiredOpen && (
        <PremiumRequiredModal
          onClose={() => setIsPremiumRequiredOpen(false)}
          onShowPlans={() => {
            setIsPremiumRequiredOpen(false);
            setIsPackageModalOpen(true); // Otwiera Twój modal z płatnościami
          }}
        />
      )}

      {isPremiumModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[200]">
          <div className="bg-white p-8 rounded-3xl w-full max-w-sm text-center shadow-2xl">
            <div className="bg-purple-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl">🚀</span>
            </div>
            <h2 className="font-bold text-xl mb-2">Wersja Premium</h2>
            <p className="text-gray-600 mb-8 text-sm">
              Aby korzystać z wielu portfeli, przejdź na plan Premium i ciesz
              się pełnią możliwości.
            </p>
            <button
              onClick={() => {
                setIsPremiumModalOpen(false);
                setIsPackageModalOpen(true);
              }}
              className="w-full bg-blue-600 text-white p-4 rounded-2xl font-bold mb-3 hover:bg-blue-700 transition"
            >
              Zobacz pakiety
            </button>
            <button
              onClick={() => setIsPremiumModalOpen(false)}
              className="w-full p-4 bg-gray-100 text-gray-700 rounded-2xl font-bold hover:bg-gray-200 transition"
            >
              Zamknij
            </button>
          </div>
        </div>
      )}

      {editingPassword && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-[200]">
          <div className="bg-white p-6 rounded-3xl w-full max-w-sm">
            <h2 className="font-bold text-lg mb-4">Ustaw nowe hasło</h2>
            <input
              type="password"
              placeholder="Nowe hasło"
              className="w-full border p-3 rounded-xl mb-4"
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <button
              onClick={async () => {
                setLoading(true);
                const { error } = await supabase.auth.updateUser({
                  password: newPassword,
                });
                if (error) alert(error.message);
                else {
                  alert("Hasło zmienione!");
                  setEditingPassword(false);
                }
                setLoading(false);
              }}
              className="w-full bg-blue-600 text-white p-3 rounded-xl font-bold flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              ) : (
                "Zapisz hasło"
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Deterministic OpenUI Lang Dashboard & Chart Formatter for Valarchi Vaathi Tools.
 * Converts verified calculator tool outputs into rich OpenUI Lang programs
 * (charts, KPI tables, callouts, and interactive follow-up buttons).
 */

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function esc(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ");
}

function numList(vals: number[]): string {
  return `[${vals.map((v) => Math.round(v)).join(", ")}]`;
}

function strList(vals: string[]): string {
  return `[${vals.map((v) => `"${esc(v)}"`).join(", ")}]`;
}

function buildKeyValueTable(rows: Array<[string, string]>): string[] {
  const labels = rows.map(([k]) => k);
  const values = rows.map(([, v]) => v);
  return [
    `kvTable = Table([kvCol1, kvCol2])`,
    `kvCol1 = Col("Metric", ${strList(labels)}, "string")`,
    `kvCol2 = Col("Value", ${strList(values)}, "string")`,
  ];
}

function formatSipDashboard(data: any, inflationRate: number): string {
  const monthly = Number(data.monthlyAmount || 0);
  const rate = Number(data.annualReturn || 0);
  const years = Math.max(1, Number(data.years || 1));
  const stepUp = Number(data.stepUpPercent || 0);
  const totalInvested = Number(data.totalInvested || 0);
  const futureValue = Number(data.futureValue || 0);
  const wealthGained = Number(data.wealthGained || 0);
  const multiple = String(data.multiplesOfInvestment || "1.00x");

  // Compute year-by-year trajectory dynamically from exact parameters
  const labels: string[] = [];
  const investedSeries: number[] = [];
  const valueSeries: number[] = [];
  const monthlyRate = rate / 100 / 12;
  let runningInvested = 0;
  let runningFV = 0;
  let currentMonthly = monthly;

  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      runningInvested += currentMonthly;
      runningFV = (runningFV + currentMonthly) * (1 + monthlyRate);
    }
    if (stepUp > 0) currentMonthly *= 1 + stepUp / 100;
    labels.push(`Yr ${y}`);
    investedSeries.push(Math.round(runningInvested));
    valueSeries.push(Math.round(runningFV));
  }

  // Real purchasing power at dynamic India CPI inflation
  const realValue = Math.round(futureValue / Math.pow(1 + inflationRate / 100, years));

  const lines = [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, areaChart, summaryTable, inflationNote, actions])`,
    `header = CardHeader("SIP Wealth Projection (${years} Years)", "Monthly SIP of ${inr(monthly)} at ${rate}% p.a.${stepUp > 0 ? ` with ${stepUp}% annual step-up` : ""}")`,
    `tags = TagBlock(["Corpus: ${inr(futureValue)}", "Invested: ${inr(totalInvested)}", "Gain: ${inr(wealthGained)}", "Multiple: ${esc(multiple)}"])`,
    `pieChart = PieChart(["Total Invested", "Wealth Gained"], ${numList([totalInvested, Math.max(0, wealthGained)])}, "donut")`,
    `areaChart = AreaChart(${strList(labels)}, [sValue, sInvested], "natural", "Year", "Amount (₹)")`,
    `sValue = Series("Projected Corpus", ${numList(valueSeries)})`,
    `sInvested = Series("Total Invested", ${numList(investedSeries)})`,
    ...buildKeyValueTable([
      ["Monthly SIP", inr(monthly)],
      ["Expected Return", `${rate}% p.a.`],
      ["Duration", `${years} Years`],
      ["Total Invested", inr(totalInvested)],
      ["Wealth Gained", inr(wealthGained)],
      ["Projected Corpus", inr(futureValue)],
      [`Real Value (at ${inflationRate}% inflation)`, inr(realValue)],
    ]),
    `summaryTable = kvTable`,
    `inflationNote = Callout("info", "Inflation-Adjusted Purchasing Power", "At ${inflationRate}% India CPI inflation over ${years} years, ${inr(futureValue)} has today's purchasing power of roughly ${inr(realValue)}.")`,
    `actions = Buttons([btnStepUp, btnGoal])`,
    `btnStepUp = Button("Simulate 10% Step-Up", @ToAssistant("Simulate this same ₹${monthly}/month SIP at ${rate}% for ${years} years with a 10% annual step-up"))`,
    `btnGoal = Button("Compare vs Lumpsum", @ToAssistant("Compare investing ₹${totalInvested} as a lumpsum vs ₹${monthly}/month SIP at ${rate}% for ${years} years"))`,
  ];
  return lines.join("\n");
}

function formatLumpsumDashboard(data: any, inflationRate: number): string {
  const invested = Number(data.investedAmount || data.amount || 0);
  const rate = Number(data.annualReturn || 0);
  const years = Math.max(1, Number(data.years || 1));
  const futureValue = Number(data.futureValue || 0);
  const wealthGained = Number(data.wealthGained || 0);
  const multiple = String(data.multiplesOfInvestment || "1.00x");

  const labels: string[] = [];
  const principalSeries: number[] = [];
  const valueSeries: number[] = [];
  for (let y = 1; y <= years; y++) {
    labels.push(`Yr ${y}`);
    principalSeries.push(Math.round(invested));
    valueSeries.push(Math.round(invested * Math.pow(1 + rate / 100, y)));
  }
  const realValue = Math.round(futureValue / Math.pow(1 + inflationRate / 100, years));

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, areaChart, inflationNote, actions])`,
    `header = CardHeader("Lumpsum Growth Dashboard", "One-time investment of ${inr(invested)} at ${rate}% p.a. for ${years} years")`,
    `tags = TagBlock(["Future Value: ${inr(futureValue)}", "Wealth Gained: ${inr(wealthGained)}", "Multiple: ${esc(multiple)}"])`,
    `pieChart = PieChart(["Principal Invested", "Wealth Gained"], ${numList([invested, Math.max(0, wealthGained)])}, "donut")`,
    `areaChart = AreaChart(${strList(labels)}, [sValue, sPrincipal], "natural", "Year", "Value (₹)")`,
    `sValue = Series("Corpus Value", ${numList(valueSeries)})`,
    `sPrincipal = Series("Principal", ${numList(principalSeries)})`,
    `inflationNote = Callout("info", "Real Purchasing Power (${inflationRate}% Inflation)", "In today's money, ${inr(futureValue)} after ${years} years equals approximately ${inr(realValue)}.")`,
    `actions = Buttons([btnSip])`,
    `btnSip = Button("Compare with Monthly SIP", @ToAssistant("If I invest ₹${Math.round(invested / (years * 12))}/month as SIP instead of ₹${invested} lumpsum at ${rate}% for ${years} years, what is the difference?"))`,
  ].join("\n");
}

function formatCompoundInterestDashboard(data: any): string {
  const principal = Number(data.principal || 0);
  const rate = Number(data.rate || 0);
  const years = Number(data.years || 0);
  const finalAmount = Number(data.finalAmount || 0);
  const totalInterest = Number(data.totalInterest || 0);
  const ruleOf72 = String(data.ruleOf72 || "");
  const rows: Array<{ year: number; startingAmount: number; interestEarned: number; endingAmount: number }> =
    Array.isArray(data.yearByYear) ? data.yearByYear : [];

  const hasRows = rows.length > 0;
  const labels = hasRows ? rows.map((r) => `Yr ${r.year}`) : ["Start", `Yr ${years}`];
  const endings = hasRows ? rows.map((r) => r.endingAmount) : [principal, finalAmount];
  const interests = hasRows ? rows.map((r) => r.interestEarned) : [0, totalInterest];

  const lines = [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, areaChart${hasRows ? ", yearTable" : ""}, ruleCallout])`,
    `header = CardHeader("Compounding Growth Breakdown", "${inr(principal)} at ${rate}% p.a. over ${years} years")`,
    `tags = TagBlock(["Final Amount: ${inr(finalAmount)}", "Total Interest: ${inr(totalInterest)}", "Rate: ${rate}%"])`,
    `areaChart = AreaChart(${strList(labels)}, [sEnding, sInterest], "natural", "Year", "Amount (₹)")`,
    `sEnding = Series("Ending Balance", ${numList(endings)})`,
    `sInterest = Series("Annual Interest", ${numList(interests)})`,
  ];

  if (hasRows) {
    lines.push(
      `yearTable = Table([colYr, colStart, colInt, colEnd])`,
      `colYr = Col("Year", ${strList(rows.map((r) => `Year ${r.year}`))}, "string")`,
      `colStart = Col("Starting", ${strList(rows.map((r) => inr(r.startingAmount)))}, "string")`,
      `colInt = Col("Interest", ${strList(rows.map((r) => inr(r.interestEarned)))}, "string")`,
      `colEnd = Col("Ending Balance", ${strList(rows.map((r) => inr(r.endingAmount)))}, "string")`
    );
  }

  lines.push(`ruleCallout = Callout("success", "Rule of 72 Insight", "${esc(ruleOf72)}")`);
  return lines.join("\n");
}

function formatFdVsMfDashboard(data: any): string {
  const invested = Number(data.investedAmount || 0);
  const years = Number(data.years || 5);
  const fdPost = Number(data.fd?.postTaxNominal ?? data.fdMaturityPostTax ?? 0);
  const fdReal = Number(data.fd?.realValue ?? fdPost);
  const mfPost = Number(data.mutualFund?.postTaxNominal ?? data.mfMaturityPostTax ?? 0);
  const mfReal = Number(data.mutualFund?.realValue ?? mfPost);
  const verdict = String(data.verdict || "Comparison complete.");

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, barChart, compTable, verdictBox, actions])`,
    `header = CardHeader("FD vs Equity Mutual Fund (${years} Years)", "Initial Investment: ${inr(invested)} | Post-Tax & Inflation-Adjusted")`,
    `tags = TagBlock(["FD Post-Tax: ${inr(fdPost)}", "MF Post-Tax: ${inr(mfPost)}", "Inflation: ${data.inflationRate || 6}%"])`,
    `barChart = BarChart(["Fixed Deposit", "Equity Mutual Fund"], [sPostTax, sRealPower], "grouped", "Instrument", "Value (₹)")`,
    `sPostTax = Series("Post-Tax Value", ${numList([fdPost, mfPost])})`,
    `sRealPower = Series("Real Value (Inflation-Adjusted)", ${numList([fdReal, mfReal])})`,
    `compTable = Table([cInst, cRate, cPost, cReal])`,
    `cInst = Col("Instrument", ["Fixed Deposit", "Equity Mutual Fund"], "string")`,
    `cRate = Col("Nominal Return", ["${data.fd?.nominalRate ?? 7}%", "${data.mutualFund?.nominalReturn ?? 12}%"], "string")`,
    `cPost = Col("Post-Tax Corpus", ["${inr(fdPost)}", "${inr(mfPost)}"], "string")`,
    `cReal = Col("Real Purchasing Power", ["${inr(fdReal)}", "${inr(mfReal)}"], "string")`,
    `verdictBox = Callout("success", "Real Wealth Verdict", "${esc(verdict)}")`,
    `actions = Buttons([btn10Yr])`,
    `btn10Yr = Button("Check 10-Year Horizon", @ToAssistant("Compare ₹${invested} in FD vs Mutual Fund over 10 years"))`,
  ].join("\n");
}

function formatGoalDashboard(data: any): string {
  const goal = Number(data.goalAmount || 0);
  const inflatedGoal = Number(data.inflatedGoal || goal);
  const years = Number(data.years || 1);
  const expectedReturn = Number(data.expectedReturn || 12);
  const inflationRate = Number(data.inflationRate || 6);
  const nominalSIP = Number(data.nominalRequiredMonthlySIP || 0);
  const requiredSIP = Number(data.requiredMonthlySIP || 0);
  const totalInvested = Number(data.totalYouWillInvest || 0);
  const wealthCreated = Number(data.wealthCreatedByCompounding || Math.max(0, inflatedGoal - totalInvested));

  const rows: Array<[string, string]> = [
    ["Goal (Today's Value)", inr(goal)],
    [`Inflation-Adjusted Target (${inflationRate}%)`, inr(inflatedGoal)],
  ];
  if (nominalSIP > 0) {
    rows.push(["Monthly SIP (Nominal Target)", `${inr(nominalSIP)}/month`]);
  }
  rows.push(
    ["Monthly SIP (Inflation-Adjusted)", `${inr(requiredSIP)}/month`],
    ["Expected Return / Horizon", `${expectedReturn}% p.a. for ${years} yrs`],
    ["Total You Will Invest", inr(totalInvested)],
    ["Wealth Created by Compounding", inr(wealthCreated)]
  );

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, summaryTable, note, actions])`,
    `header = CardHeader("Goal-Based SIP Plan (${years} Years)", "Target: ${inr(goal)} today → ${inr(inflatedGoal)} inflation-adjusted")`,
    `tags = TagBlock(["Inflation-Adj SIP: ${inr(requiredSIP)}/mo", ${nominalSIP > 0 ? `"Nominal SIP: ${inr(nominalSIP)}/mo", ` : ""}"Return: ${expectedReturn}%", "Inflation: ${inflationRate}%"])`,
    `pieChart = PieChart(["Your Total Investment", "Compounding Wealth"], ${numList([totalInvested, Math.max(0, wealthCreated)])}, "donut")`,
    ...buildKeyValueTable(rows),
    `summaryTable = kvTable`,
    `note = Callout("info", "Assumptions & Inflation Adjustment", "Assumes ${expectedReturn}% p.a. compounded monthly (beginning-of-month SIP) and ${inflationRate}% annual inflation. A ${inr(goal)} goal today will cost ${inr(inflatedGoal)} in ${years} years. Educational estimate only, not guaranteed returns.")`,
    `actions = Buttons([btnConservative, btnStepUp])`,
    `btnConservative = Button("Try 10% Return", @ToAssistant("Calculate the monthly SIP needed for ₹${goal} in ${years} years at 10% return and ${inflationRate}% inflation"))`,
    `btnStepUp = Button("Simulate 10% Step-Up", @ToAssistant("Simulate a ₹${requiredSIP}/month SIP at ${expectedReturn}% for ${years} years with a 10% annual step-up"))`,
  ].join("\n");
}

function formatRetirementDashboard(data: any): string {
  const retireAge = Number(data.retireAge || 60);
  const currentAge = Number(data.currentAge || 30);
  const yearsToRetire = Math.max(1, Number(data.yearsToRetire ?? (retireAge - currentAge)));
  const monthlyExpense = Number(data.currentMonthlyExpense || data.monthlyExpense || 50000);
  const existingCorpus = Number(data.existingCorpus || 0);
  const existingCorpusFV = Number(data.existingCorpusFV || 0);
  const corpus = Number(data.corpusNeeded ?? data.requiredCorpus ?? 0);
  const monthlySip = Number(data.requiredMonthlySIP ?? data.requiredMonthlySip ?? 0);
  const totalInvested = monthlySip * yearsToRetire * 12;
  const compoundingGain = Math.max(0, corpus - totalInvested - existingCorpus);

  const tableRows: Array<[string, string]> = [
    ["Horizon / Target Age", `${yearsToRetire} Years (Age ${retireAge})`],
    ["Current Monthly Expense", `${inr(monthlyExpense)}/month`],
  ];
  if (existingCorpus > 0) {
    tableRows.push(["Existing Portfolio", `${inr(existingCorpus)} (grows to ${inr(existingCorpusFV)})`]);
  }
  tableRows.push(
    ["Required Retirement Corpus", inr(corpus)],
    ["Recommended Monthly SIP", `${inr(monthlySip)}/month`],
    ["Estimated Total SIP Invested", inr(totalInvested)]
  );

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, summaryTable, note])`,
    `header = CardHeader("Retirement & FIRE Corpus Plan", "${yearsToRetire} years to build (Target age ${retireAge})")`,
    `tags = TagBlock(["Target Corpus: ${inr(corpus)}", "Monthly SIP: ${inr(monthlySip)}/mo", "Current Expense: ${inr(monthlyExpense)}/mo"])`,
    `pieChart = PieChart(["Total SIP Invested", "Compounding Growth"], ${numList([totalInvested, compoundingGain])}, "donut")`,
    ...buildKeyValueTable(tableRows),
    `summaryTable = kvTable`,
    `note = Callout("success", "Inflation-Protected Retirement", "Your required corpus of ${inr(corpus)} accounts for rising living expenses up to retirement and post-retirement withdrawals.")`,
  ].join("\n");
}

function formatTaxCompareDashboard(data: any): string {
  const oldTax = Number(data.oldRegime?.taxPayable ?? data.oldRegimeTax ?? 0);
  const newTax = Number(data.newRegime?.taxPayable ?? data.newRegimeTax ?? 0);
  const savings = Math.abs(oldTax - newTax);
  const recommendation = String(
    data.recommendation || data.recommendedRegime || (oldTax > newTax ? "New Tax Regime" : "Old Tax Regime")
  );

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, barChart, summaryTable, verdict])`,
    `header = CardHeader("Old vs New Income Tax Regime", "Annual tax liability comparison")`,
    `tags = TagBlock(["Old Regime: ${inr(oldTax)}", "New Regime: ${inr(newTax)}", "Tax Saved: ${inr(savings)}"])`,
    `barChart = BarChart(["Old Tax Regime", "New Tax Regime"], [sTax], "grouped", "Regime", "Tax Payable (₹)")`,
    `sTax = Series("Annual Tax Payable", ${numList([oldTax, newTax])})`,
    ...buildKeyValueTable([
      ["Old Tax Regime Liability", inr(oldTax)],
      ["New Tax Regime Liability", inr(newTax)],
      ["Net Annual Tax Savings", inr(savings)],
      ["Recommended Regime", recommendation],
    ]),
    `summaryTable = kvTable`,
    `verdict = Callout("success", "Recommended: ${esc(recommendation)}", "Choosing ${esc(recommendation)} saves you ${inr(savings)} in annual income tax.")`,
  ].join("\n");
}

function formatPpfDashboard(data: any): string {
  const annual = Number(data.annualDeposit || 0);
  const years = Number(data.years || 15);
  const maturity = Number(data.maturityAmount || 0);
  const invested = Number(data.totalInvested || 0);
  const interest = Number(data.interestEarned || 0);
  const rateLabel = String(data.rate || "7.1%");

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, summaryTable, note])`,
    `header = CardHeader("Public Provident Fund (PPF) Projection", "${inr(annual)}/year for ${years} years at ${esc(rateLabel)} tax-free")`,
    `tags = TagBlock(["Maturity: ${inr(maturity)}", "Deposited: ${inr(invested)}", "Tax-Free Interest: ${inr(interest)}"])`,
    `pieChart = PieChart(["Total Deposited", "Tax-Free Interest"], ${numList([invested, Math.max(0, interest)])}, "donut")`,
    ...buildKeyValueTable([
      ["Annual Deposit", inr(annual)],
      ["Lock-in / Tenure", `${years} Years`],
      ["Total Deposited", inr(invested)],
      ["Tax-Free Interest Earned", inr(interest)],
      ["Maturity Value", inr(maturity)],
    ]),
    `summaryTable = kvTable`,
    `note = Callout("success", "EEE Tax-Free Status", "PPF enjoys Exempt-Exempt-Exempt (EEE) status: contributions (Sec 80C), interest, and maturity proceeds are 100% tax-free.")`,
  ].join("\n");
}

function formatEmiDashboard(data: any): string {
  const loan = Number(data.loanAmount || 0);
  const rate = Number(data.annualInterestRate || 0);
  const tenure = Number(data.tenureYears || 0);
  const emi = Number(data.monthlyEmi || 0);
  const totalInterest = Number(data.totalInterestPayable || 0);
  const totalPayable = Number(data.totalAmountPayable || 0);

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, summaryTable, note])`,
    `header = CardHeader("Loan EMI & Interest Breakdown", "${inr(loan)} loan at ${rate}% p.a. for ${tenure} years")`,
    `tags = TagBlock(["Monthly EMI: ${inr(emi)}", "Total Interest: ${inr(totalInterest)}", "Total Repayment: ${inr(totalPayable)}"])`,
    `pieChart = PieChart(["Principal Loan", "Total Interest"], ${numList([loan, Math.max(0, totalInterest)])}, "donut")`,
    ...buildKeyValueTable([
      ["Loan Principal", inr(loan)],
      ["Interest Rate", `${rate}% p.a.`],
      ["Tenure", `${tenure} Years`],
      ["Monthly EMI", `${inr(emi)}/month`],
      ["Total Interest Payable", inr(totalInterest)],
      ["Total Repayment", inr(totalPayable)],
    ]),
    `summaryTable = kvTable`,
    `note = Callout("info", "Interest-to-Principal Tip", "Making 1 extra EMI prepayment per year can shave several years off your loan tenure and save lakhs in interest.")`,
  ].join("\n");
}

function formatEmergencyFundDashboard(data: any): string {
  const expenses = Number(data.monthlyExpenses || 0);
  const months = Number(data.monthsOfSafety || 6);
  const required = Number(data.requiredEmergencyFund || 0);
  const bankCash = Number(data.recommendedAllocation?.instantCashInBank || 0);
  const liquidFunds = Number(data.recommendedAllocation?.liquidOrArbitrageFunds || 0);

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, tags, pieChart, summaryTable, note])`,
    `header = CardHeader("Emergency Safety Net Plan", "${months} months of essential expenses (${inr(expenses)}/mo)")`,
    `tags = TagBlock(["Target Buffer: ${inr(required)}", "Bank Cash (20%): ${inr(bankCash)}", "Liquid Funds (80%): ${inr(liquidFunds)}"])`,
    `pieChart = PieChart(["Instant Bank Cash (20%)", "Liquid / Arbitrage Funds (80%)"], ${numList([bankCash, liquidFunds])}, "donut")`,
    ...buildKeyValueTable([
      ["Monthly Essential Expenses", inr(expenses)],
      ["Safety Runway", `${months} Months`],
      ["Total Emergency Fund", inr(required)],
      ["Instant Cash in Savings/Sweep FD", inr(bankCash)],
      ["Liquid / Arbitrage Mutual Funds", inr(liquidFunds)],
    ]),
    `summaryTable = kvTable`,
    `note = Callout("success", "Liquidity First", "Keep emergency funds separate from equity investments so you never have to sell mutual funds during a market downturn.")`,
  ].join("\n");
}

function formatGenericToolDashboard(toolName: string, data: Record<string, unknown>): string {
  const isNonCurrencyKey = (key: string) =>
    /(year|month|age|rate|pct|percent|ratio|tenure|count|score|multiple|slab|stepup)/i.test(key);

  const rows: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === null || v === undefined || typeof v === "object") continue;
    const label = k.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
    const formatted =
      typeof v === "number"
        ? isNonCurrencyKey(k)
          ? v.toLocaleString("en-IN")
          : inr(v)
        : String(v);
    rows.push([label, formatted]);
  }

  const title = toolName.replace(/Calc$/, " Calculator").replace(/([A-Z])/g, " $1").trim();
  if (rows.length === 0) {
    return [
      `root = Stack([mainCard])`,
      `mainCard = Card([header])`,
      `header = CardHeader("${esc(title)}", "Calculation completed")`,
    ].join("\n");
  }

  return [
    `root = Stack([mainCard])`,
    `mainCard = Card([header, summaryTable])`,
    `header = CardHeader("${esc(title)}", "Verified calculation breakdown")`,
    ...buildKeyValueTable(rows),
    `summaryTable = kvTable`,
  ].join("\n");
}

export function formatToolResultToOpenUI(
  toolName: string,
  data: any,
  inflationRate: number = 6
): string {
  switch (toolName) {
    case "sipCalculator":
      return formatSipDashboard(data, inflationRate);
    case "lumpsumCalculator":
      return formatLumpsumDashboard(data, inflationRate);
    case "compoundInterestCalc":
      return formatCompoundInterestDashboard(data);
    case "fdVsMfCompare":
      return formatFdVsMfDashboard(data);
    case "goalPlanner":
      return formatGoalDashboard(data);
    case "retirementCalc":
      return formatRetirementDashboard(data);
    case "taxCompare":
      return formatTaxCompareDashboard(data);
    case "ppfCalc":
      return formatPpfDashboard(data);
    case "emiCalc":
      return formatEmiDashboard(data);
    case "emergencyFundCalc":
      return formatEmergencyFundDashboard(data);
    default:
      return formatGenericToolDashboard(toolName, data || {});
  }
}

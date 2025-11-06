let estateChart = null;
let clickCount = 0; // Initialize click counter

function toggleBlurOverlay() {
  const blurContainers = document.querySelectorAll('.blur-container');
  const isUnlocked = localStorage.getItem("hasSubmittedContactForm") === "true";

  blurContainers.forEach(container => {
    if (isUnlocked) {
      container.classList.add('blur-removed');
    } else {
      container.classList.remove('blur-removed');
    }
  });
}

function createEstateChart(data) {
  const ctx = document.getElementById('estateChart').getContext('2d');
  
  // Destroy existing chart if it exists
  if (estateChart) {
    estateChart.destroy();
  }

  estateChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Total Estate', 'Deductions', 'Net Estate', 'Taxable Amount', 'Tax Due'],
      datasets: [{
        label: 'Estate Breakdown',
        data: [
          data.totalEstateValue,
          data.totalDeductions,
          data.netEstateValue,
          data.taxableAmount,
          data.taxDue
        ],
        backgroundColor: [
          'rgba(54, 162, 235, 0.6)',  // Blue
          'rgba(255, 99, 132, 0.6)',  // Red
          'rgba(75, 192, 192, 0.6)',  // Green
          'rgba(153, 102, 255, 0.6)', // Purple
          'rgba(255, 159, 64, 0.6)'   // Orange
        ],
        borderColor: [
          'rgba(54, 162, 235, 1)',
          'rgba(255, 99, 132, 1)',
          'rgba(75, 192, 192, 1)',
          'rgba(153, 102, 255, 1)',
          'rgba(255, 159, 64, 1)'
        ],
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: function(value) {
              return '£' + value.toLocaleString();
            }
          }
        }
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: function(context) {
              return '£' + context.parsed.y.toLocaleString();
            }
          }
        }
      }
    }
  });
}

function calculateIHT(values) {
  // Constants for IHT calculation
  const NILRATE_BAND = 325000;
  const RESIDENCE_NILRATE_BAND = 175000;
  const STANDARD_RATE = 0.4; // 40%
  const REDUCED_RATE = 0.36; // 36% if 10% or more given to charity
  
  // Taper relief percentages for gifts
  const TAPER_RELIEF = {
    '3_4': 0.2,  // 20% relief (80% of tax paid)
    '4_5': 0.4,  // 40% relief (60% of tax paid)
    '5_6': 0.6,  // 60% relief (40% of tax paid)
    '6_7': 0.8   // 80% relief (20% of tax paid)
  };

  // RNRB taper threshold
  const RNRB_TAPER_THRESHOLD = 2000000;

  // Calculate total property value
  let totalPropertyValue = values.mainResidence + values.otherProperty;

  // Calculate total assets
  let totalAssets = values.savings + 
                    values.investments + 
                    values.valuables + 
                    values.vehicles + 
                    values.lifeInsurance + 
                    values.pensionLump + 
                    values.otherAssets;

  // Calculate total deductions
  let totalDeductions = values.mortgage + 
                       values.debts + 
                       values.funeralCosts;

  // Calculate gifts with taper relief
  let totalGiftsValue = values.gifts_0_3;
  let giftsWithTaperRelief = totalGiftsValue;

  // Apply taper relief to gifts
  giftsWithTaperRelief += values.gifts_3_4 * (1 - TAPER_RELIEF['3_4']);
  giftsWithTaperRelief += values.gifts_4_5 * (1 - TAPER_RELIEF['4_5']);
  giftsWithTaperRelief += values.gifts_5_6 * (1 - TAPER_RELIEF['5_6']);
  giftsWithTaperRelief += values.gifts_6_7 * (1 - TAPER_RELIEF['6_7']);

  // Calculate total estate value
  let totalEstateValue = totalPropertyValue + totalAssets + giftsWithTaperRelief;

  // Calculate net estate value after deductions
  let netEstateValue = totalEstateValue - totalDeductions;

  // Calculate available nil-rate band
  let availableNilRateBand = NILRATE_BAND;

  // Add residence nil-rate band if applicable
  if (values.maritalStatus === 'married') {
    availableNilRateBand *= 2; // Double nil-rate band for married couples
    
    // Only add RNRB if property is being left to descendants
    if (values.mainResidence > 0 && values.toDescendants === 'yes') {
      let rnrbAmount = RESIDENCE_NILRATE_BAND * 2;
      
      // Apply RNRB taper for estates over £2m
      if (netEstateValue > RNRB_TAPER_THRESHOLD) {
        let excessAmount = netEstateValue - RNRB_TAPER_THRESHOLD;
        let taperReduction = Math.min(rnrbAmount, Math.floor(excessAmount / 2));
        rnrbAmount = Math.max(0, rnrbAmount - taperReduction);
      }
      
      availableNilRateBand += rnrbAmount;
    }
  } else {
    // Only add RNRB if property is being left to descendants
    if (values.mainResidence > 0 && values.toDescendants === 'yes') {
      let rnrbAmount = RESIDENCE_NILRATE_BAND;
      
      // Apply RNRB taper for estates over £2m
      if (netEstateValue > RNRB_TAPER_THRESHOLD) {
        let excessAmount = netEstateValue - RNRB_TAPER_THRESHOLD;
        let taperReduction = Math.min(rnrbAmount, Math.floor(excessAmount / 2));
        rnrbAmount = Math.max(0, rnrbAmount - taperReduction);
      }
      
      availableNilRateBand += rnrbAmount;
    }
  }

  // Subtract reliefs
  let totalReliefs = values.businessRelief + values.agriculturalRelief;
  let valueAfterReliefs = netEstateValue - totalReliefs;

  // Calculate taxable amount
  let taxableAmount = Math.max(0, valueAfterReliefs - availableNilRateBand);

  // Determine tax rate based on charity percentage
  let taxRate = values.charityPercent >= 10 ? REDUCED_RATE : STANDARD_RATE;

  // Calculate tax due
  let taxDue = taxableAmount * taxRate;

  // Calculate effective tax rate
  let effectiveRate = netEstateValue > 0 ? (taxDue / netEstateValue) * 100 : 0;

  // Format currency values
  const formatCurrency = (value) => '£' + value.toFixed(2).replace(/\d(?=(\d{3})+\.)/g, '$&,');

  // Update display elements
  document.getElementById('total_estate').textContent = formatCurrency(totalEstateValue);
  document.getElementById('total_deductions').textContent = formatCurrency(totalDeductions);
  document.getElementById('net_estate').textContent = formatCurrency(netEstateValue);
  document.getElementById('nil_rate_band').textContent = formatCurrency(availableNilRateBand);
  document.getElementById('taxable_amount').textContent = formatCurrency(taxableAmount);
  document.getElementById('tax_due').textContent = formatCurrency(taxDue);
  document.getElementById('effective_rate').textContent = effectiveRate.toFixed(1) + '%';

  // Update the chart with the new values
  createEstateChart({
    totalEstateValue,
    totalDeductions,
    netEstateValue,
    taxableAmount,
    taxDue
  });

  return {
    totalEstateValue,
    totalDeductions,
    netEstateValue,
    taxableAmount,
    taxDue,
    effectiveRate
  };
}

// Chart functions temporarily disabled
function createAreaChart() {
  return null;
}

function createPieChart() {
  return null;
}

function validateInput(inputElement, value, min, max) {
  if (isNaN(value) || value < min || value > max) {
    inputElement.style.backgroundColor = "#ffebee";
    inputElement.style.color = "#c62828";
    return false;
  } else {
    inputElement.style.backgroundColor = "white";
    inputElement.style.color = "black";
    return true;
  }
}

function updateIHTCalculation() {
  const elements = {
    maritalStatus: document.getElementById("marital_status"),
    mainResidence: document.getElementById("main_residence"),
    toDescendants: document.getElementById("to_descendants"),
    otherProperty: document.getElementById("other_property"),
    mortgage: document.getElementById("mortgage"),
    savings: document.getElementById("savings"),
    investments: document.getElementById("investments"),
    valuables: document.getElementById("valuables"),
    vehicles: document.getElementById("vehicles"),
    lifeInsurance: document.getElementById("life_insurance"),
    pensionLump: document.getElementById("pension_lump"),
    otherAssets: document.getElementById("other_assets"),
    debts: document.getElementById("debts"),
    funeralCosts: document.getElementById("funeral_costs"),
    charityPercent: document.getElementById("charity_percent"),
    businessRelief: document.getElementById("business_relief"),
    agriculturalRelief: document.getElementById("agricultural_relief"),
    gifts_0_3: document.getElementById("gifts_0_3"),
    gifts_3_4: document.getElementById("gifts_3_4"),
    gifts_4_5: document.getElementById("gifts_4_5"),
    gifts_5_6: document.getElementById("gifts_5_6"),
    gifts_6_7: document.getElementById("gifts_6_7")
  };

  const values = {
    maritalStatus: elements.maritalStatus.value,
    mainResidence: parseFloat(elements.mainResidence.value) || 0,
    toDescendants: elements.toDescendants.value,
    otherProperty: parseFloat(elements.otherProperty.value) || 0,
    mortgage: parseFloat(elements.mortgage.value) || 0,
    savings: parseFloat(elements.savings.value) || 0,
    investments: parseFloat(elements.investments.value) || 0,
    valuables: parseFloat(elements.valuables.value) || 0,
    vehicles: parseFloat(elements.vehicles.value) || 0,
    lifeInsurance: parseFloat(elements.lifeInsurance.value) || 0,
    pensionLump: parseFloat(elements.pensionLump.value) || 0,
    otherAssets: parseFloat(elements.otherAssets.value) || 0,
    debts: parseFloat(elements.debts.value) || 0,
    funeralCosts: parseFloat(elements.funeralCosts.value) || 0,
    charityPercent: parseFloat(elements.charityPercent.value) || 0,
    businessRelief: parseFloat(elements.businessRelief.value) || 0,
    agriculturalRelief: parseFloat(elements.agriculturalRelief.value) || 0,
    gifts_0_3: parseFloat(elements.gifts_0_3.value) || 0,
    gifts_3_4: parseFloat(elements.gifts_3_4.value) || 0,
    gifts_4_5: parseFloat(elements.gifts_4_5.value) || 0,
    gifts_5_6: parseFloat(elements.gifts_5_6.value) || 0,
    gifts_6_7: parseFloat(elements.gifts_6_7.value) || 0
  };

  // Validate numeric inputs
  const validInputs = Object.entries(elements).reduce((acc, [key, element]) => {
    if (key === 'maritalStatus' || key === 'toDescendants') return acc;
    const value = values[key];
    acc[key] = validateInput(element, value, 0, key === 'charityPercent' ? 100 : 999999999);
    return acc;
  }, {});

  if (!Object.values(validInputs).every(Boolean)) {
    document.getElementById('error-message').style.display = 'block';
    document.getElementById('error-message').textContent = 'Please check your input values';
    return;
  }

  document.getElementById('error-message').style.display = 'none';
  calculateIHT(values);

  // Don't trigger popup if already submitted
  if (localStorage.getItem("hasSubmittedContactForm") === "true") {
    return;
  }

  clickCount++;
  console.log('Click count:', clickCount);

  if (clickCount === 4) {
    clickCount = 0;
    if (typeof elementorProFrontend !== 'undefined' && elementorProFrontend.modules.popup) {
      console.log('Showing popup');
      elementorProFrontend.modules.popup.showPopup({ id: 3311 });
    } else {
      console.error('Elementor Pro Popup module not found');
    }
  }

  toggleBlurOverlay();
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  // Reset click counter on page load
  clickCount = 0;

  const observer = new MutationObserver(() => {
    const popupForm = document.querySelector('.elementor-popup form');
    if (popupForm) {
      popupForm.addEventListener('submit', () => {
        localStorage.setItem("hasSubmittedContactForm", "true");
      });
      observer.disconnect(); // Only attach once
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  // Initialize calculator
  updateIHTCalculation();
  toggleBlurOverlay();
});

// HubSpot form submission handler
document.addEventListener('DOMContentLoaded', function () {
  window.addEventListener('message', function (event) {
    if (
      event.data.type === 'hsFormCallback' &&
      event.data.eventName === 'onFormSubmitted'
    ) {
      console.log("HubSpot form was submitted!");
      localStorage.setItem("hasSubmittedContactForm", "true");
      toggleBlurOverlay();
    }
  });
});



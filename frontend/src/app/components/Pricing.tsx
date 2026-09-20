import { useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Check, Sparkles, ArrowLeft } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { PricingPlan, SubscriptionPlan } from '../types';

const PLAN_MONTHS: Record<SubscriptionPlan, number> = {
  monthly: 1,
  quarterly: 3,
  six_month: 6,
  annual: 12,
};

const pricingPlans: PricingPlan[] = [
  {
    id: 'monthly',
    name: 'Monthly',
    duration: '1 Month',
    price: 999,
    features: [
      'Unlimited inventory items',
      'Complete transaction management',
      'Sales & purchase tracking',
      'Payment tracking & receivables',
      'Bill generation & printing',
      'Analytics & reports',
      'Bundle items support',
      'Mobile & desktop responsive',
      'Priority email support',
    ],
  },
  {
    id: 'quarterly',
    name: 'Quarterly',
    duration: '3 Months',
    price: 2699,
    features: [
      'All Monthly features',
      'Save ₹298 vs monthly',
      'Extended support',
      'Quarterly business insights',
      'Priority feature requests',
    ],
  },
  {
    id: 'six_month',
    name: 'Half Yearly',
    duration: '6 Months',
    price: 5199,
    popular: true,
    features: [
      'All Monthly features',
      'Save ₹795 vs monthly',
      'Best mid-term value',
      'Bi-annual business review',
      'Priority feature requests',
      'Dedicated support channel',
    ],
  },
  {
    id: 'annual',
    name: 'Annual',
    duration: '12 Months',
    price: 9999,
    features: [
      'All Monthly features',
      'Save ₹1,989 vs monthly',
      'Best value for money',
      'Dedicated account manager',
      'Annual business review',
      'Premium support',
      'Early access to new features',
    ],
  },
];

export function Pricing() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleSelectPlan = (planId: SubscriptionPlan) => {
    navigate(`/checkout?plan=${planId}`);
  };

  return (
    <div className="h-screen overflow-y-auto bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <div className="container mx-auto px-4 py-12">
        {user && (
          <Button variant="ghost" onClick={() => navigate('/')} className="mb-6">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Back to Dashboard
          </Button>
        )}

        <div className="text-center mb-12">
          <div className="flex items-center justify-center mb-4">
            <Sparkles className="w-8 h-8 text-blue-600 mr-2" />
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900">
              Simple, Transparent Pricing
            </h1>
          </div>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            Choose the perfect plan for your business. All plans include full access to all features.
          </p>
          <p className="text-sm text-gray-500 mt-2">
            All prices in Indian Rupees (₹) • No hidden fees • Cancel anytime
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto mb-12">
          {pricingPlans.map((plan) => (
            <Card
              key={plan.id}
              className={`relative p-8 ${
                plan.popular
                  ? 'border-2 border-blue-500 shadow-xl scale-105'
                  : 'border border-gray-200'
              }`}
            >
              {plan.popular && (
                <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-blue-600 text-white px-4 py-1">
                  Most Popular
                </Badge>
              )}

              <div className="text-center mb-6">
                <h3 className="text-2xl font-bold text-gray-900 mb-2">{plan.name}</h3>
                <div className="mb-4">
                  <span className="text-4xl font-bold text-gray-900">{formatINR(plan.price)}</span>
                  <span className="text-gray-600 ml-2">/ {plan.duration}</span>
                </div>
                <p className="text-sm text-gray-500">
                  {formatINR(Math.floor(plan.price / PLAN_MONTHS[plan.id]))}/month
                </p>
              </div>

              <ul className="space-y-3 mb-8">
                {plan.features.map((feature, index) => (
                  <li key={index} className="flex items-start">
                    <Check className="w-5 h-5 text-green-600 mr-3 flex-shrink-0 mt-0.5" />
                    <span className="text-gray-700">{feature}</span>
                  </li>
                ))}
              </ul>

              <Button
                onClick={() => handleSelectPlan(plan.id)}
                className={`w-full ${
                  plan.popular
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-gray-900 hover:bg-gray-800'
                }`}
              >
                Get Started
              </Button>
            </Card>
          ))}
        </div>

        <div className="mt-16 max-w-4xl mx-auto text-center">
          <h3 className="text-2xl font-bold text-gray-900 mb-4">Frequently Asked Questions</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-left">
            <div>
              <h4 className="font-semibold text-gray-900 mb-2">Can I cancel anytime?</h4>
              <p className="text-gray-600 text-sm">
                Yes, you can cancel your subscription at any time. Your access will continue until the end of your billing period.
              </p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900 mb-2">Do you offer refunds?</h4>
              <p className="text-gray-600 text-sm">
                We offer a 7-day money-back guarantee if you're not satisfied with our service.
              </p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900 mb-2">What payment methods do you accept?</h4>
              <p className="text-gray-600 text-sm">
                We accept major cards, UPI, and other methods available through Stripe Checkout.
              </p>
            </div>
            <div>
              <h4 className="font-semibold text-gray-900 mb-2">Is there a free trial?</h4>
              <p className="text-gray-600 text-sm">
                New users get a 14-day free trial with full access to all features. No credit card required.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

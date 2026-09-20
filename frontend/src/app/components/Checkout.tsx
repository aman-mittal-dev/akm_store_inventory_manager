import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ArrowLeft, CreditCard, Loader2, Shield, Lock } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { SubscriptionPlan } from '../types';
import { toast } from 'sonner';

const VALID_PLANS: SubscriptionPlan[] = ['monthly', 'quarterly', 'six_month', 'annual'];

function getPlanDetails(plan: SubscriptionPlan) {
  switch (plan) {
    case 'monthly':
      return { name: 'Monthly Plan', duration: '1 Month', price: 999, months: 1 };
    case 'quarterly':
      return { name: 'Quarterly Plan', duration: '3 Months', price: 2699, months: 3, savings: 298 };
    case 'six_month':
      return { name: '6-Month Plan', duration: '6 Months', price: 5199, months: 6, savings: 795 };
    case 'annual':
      return { name: 'Annual Plan', duration: '12 Months', price: 9999, months: 12, savings: 1989 };
  }
}

export function Checkout() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, createSubscription } = useAuth();
  const [isProcessing, setIsProcessing] = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');

  const planParam = searchParams.get('plan') as SubscriptionPlan | null;
  const isValidPlan = !!planParam && VALID_PLANS.includes(planParam);

  useEffect(() => {
    if (!isValidPlan) {
      navigate('/pricing');
    }
  }, [isValidPlan, navigate]);

  useEffect(() => {
    if (searchParams.get('canceled') === '1') {
      toast.message('Checkout canceled', {
        description: 'You can complete payment whenever you are ready.',
      });
    }
  }, [searchParams]);

  if (!user || !isValidPlan || !planParam) {
    return null;
  }

  const planDetails = getPlanDetails(planParam);
  const totalWithGst = Math.round(planDetails.price * 1.18);

  const handlePayment = async () => {
    setIsProcessing(true);
    const result = await createSubscription(planParam);
    if (!result.success) {
      toast.error('Could not start checkout. Please try again.');
      setIsProcessing(false);
    }
    // On success, createSubscription redirects to Stripe Checkout.
  };

  return (
    <div className="h-screen overflow-y-auto bg-gradient-to-br from-blue-50 via-white to-purple-50 py-12 px-4">
      <div className="container mx-auto max-w-5xl">
        <Button variant="ghost" onClick={() => navigate('/pricing')} className="mb-6">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Pricing
        </Button>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <div className="lg:col-span-2">
            <Card className="p-6 sticky top-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Order Summary</h2>

              <div className="mb-6">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-gray-700 font-medium">{planDetails.name}</span>
                  {'savings' in planDetails && planDetails.savings ? (
                    <Badge className="bg-green-100 text-green-800">
                      Save {formatINR(planDetails.savings)}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-sm text-gray-500">{planDetails.duration} subscription</p>
              </div>

              <div className="border-t border-gray-200 pt-4 mb-4 space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-600">Subtotal:</span>
                  <span className="text-gray-900">{formatINR(planDetails.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Tax (GST 18%):</span>
                  <span className="text-gray-900">{formatINR(Math.round(planDetails.price * 0.18))}</span>
                </div>
                <div className="border-t border-gray-200 pt-3 flex justify-between items-center">
                  <span className="text-lg font-bold text-gray-900">Total:</span>
                  <span className="text-2xl font-bold text-blue-600">{formatINR(totalWithGst)}</span>
                </div>
              </div>

              <div className="bg-blue-50 rounded-lg p-4 border border-blue-100">
                <h3 className="text-sm font-semibold text-blue-900 mb-2">What's Included:</h3>
                <ul className="text-sm text-blue-800 space-y-1">
                  <li>✓ Full access to all features</li>
                  <li>✓ Unlimited inventory items</li>
                  <li>✓ Priority support</li>
                  <li>✓ Regular updates</li>
                  <li>✓ Mobile & desktop access</li>
                </ul>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-3">
            <Card className="p-6 md:p-8">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-gray-900">Payment Details</h2>
                <div className="flex items-center gap-2 text-sm text-gray-600">
                  <Shield className="w-4 h-4" />
                  <span>Secure Checkout</span>
                </div>
              </div>

              <div className="mb-6">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Account Information</h3>
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-gray-600">Name:</span>
                    <span className="font-medium text-gray-900">{user.name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600">Email:</span>
                    <span className="font-medium text-gray-900">{user.email}</span>
                  </div>
                </div>
              </div>

              <div className="mb-6">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Payment Method</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethod('upi')}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      selectedPaymentMethod === 'upi'
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="text-center">
                      <div className="font-semibold text-gray-900 mb-1">UPI</div>
                      <div className="text-xs text-gray-500">Google Pay, PhonePe</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethod('card')}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      selectedPaymentMethod === 'card'
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="text-center">
                      <div className="font-semibold text-gray-900 mb-1">Card</div>
                      <div className="text-xs text-gray-500">Credit/Debit</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethod('netbanking')}
                    className={`p-4 rounded-lg border-2 transition-all ${
                      selectedPaymentMethod === 'netbanking'
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="text-center">
                      <div className="font-semibold text-gray-900 mb-1">Net Banking</div>
                      <div className="text-xs text-gray-500">All banks</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="mb-6 bg-gray-50 rounded-lg p-6 border border-gray-200">
                <div className="flex items-center gap-2 mb-4 text-amber-700">
                  <Lock className="w-4 h-4" />
                  <span className="text-sm font-medium">You will complete payment on Stripe</span>
                </div>
                <p className="text-sm text-gray-600">
                  Click Pay to continue to Stripe Checkout. Options above are for preview only;
                  Stripe collects payment securely.
                </p>
              </div>

              <div className="mb-6">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1 w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                    defaultChecked
                  />
                  <span className="text-sm text-gray-600">
                    I agree to the{' '}
                    <a href="#" className="text-blue-600 hover:underline">
                      Terms of Service
                    </a>{' '}
                    and{' '}
                    <a href="#" className="text-blue-600 hover:underline">
                      Privacy Policy
                    </a>
                  </span>
                </label>
              </div>

              <Button
                onClick={handlePayment}
                disabled={isProcessing}
                className="w-full bg-blue-600 hover:bg-blue-700 text-lg py-6"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    Redirecting to Stripe…
                  </>
                ) : (
                  <>
                    <CreditCard className="w-5 h-5 mr-2" />
                    Pay {formatINR(totalWithGst)}
                  </>
                )}
              </Button>

              <p className="text-xs text-center text-gray-500 mt-4">
                Your payment is secured with 256-bit SSL encryption
              </p>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
